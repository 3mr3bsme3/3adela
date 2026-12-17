const pool = require('../config/db');
const axios = require('axios');
const eloService = require('./eloService');
const fairPlayService = require('./fairPlayService');

/**
 * Real-time background submission watcher for Codeforces live duels
 */
class SubmissionWatcher {
  constructor() {
    this.intervalId = null;
    this.isPolling = false;
    this.io = null;
    this.pendingVerifications = new Map(); // `${matchId}_${userId}` -> metadata
    this.verifiedSolves = new Set();       // `${matchId}_${userId}` -> verified HUMAN
  }

  setIo(io) {
    this.io = io;
  }

  start(intervalMs = 1500) {
    if (this.intervalId) return;
    this.intervalId = setInterval(() => this.checkAllActiveMatches(), intervalMs);
    console.log('[SubmissionWatcher] Background Codeforces live submission watcher started (polling every 1.5s)');
  }

  stop() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  async checkAllActiveMatches() {
    if (this.isPolling) return;
    this.isPolling = true;

    try {
      const [matches] = await pool.query(
        `SELECT m.*, 
                u1.cf_handle AS p1_cf, u1.display_name AS p1_display, u1.username AS p1_username, u1.duel_rating AS p1_rating,
                u2.cf_handle AS p2_cf, u2.display_name AS p2_display, u2.username AS p2_username, u2.duel_rating AS p2_rating
         FROM matches m
         JOIN users u1 ON m.player1_id = u1.id
         JOIN users u2 ON m.player2_id = u2.id
         WHERE m.result = 'in_progress' 
           AND m.start_time IS NOT NULL`
      );

      for (const match of matches) {
        await this.checkMatchSubmissions(match);
      }

      // Check all active team duels
      await this.checkAllActiveTeamDuels();
    } catch (e) {
      console.error('[SubmissionWatcher Error]', e.message);
    } finally {
      this.isPolling = false;
    }
  }

  async checkMatchSubmissions(match) {
    try {
      let problems = [];
      if (Array.isArray(match.problem_tags)) {
        problems = match.problem_tags;
      } else if (typeof match.problem_tags === 'string') {
        try { problems = JSON.parse(match.problem_tags); } catch(e) { problems = []; }
      }
      if (!Array.isArray(problems) || problems.length === 0) {
        problems = [{
          id: 'p_1',
          name: match.problem_name,
          contestId: match.cf_contest_id,
          index: match.cf_index,
          rating: match.problem_rating,
          url: match.problem_url
        }];
      }

      const matchStartUnix = Math.floor(new Date(match.start_time).getTime() / 1000);
      const players = [
        { id: match.player1_id, handle: match.p1_cf, name: match.p1_display || match.p1_username, isP1: true },
        { id: match.player2_id, handle: match.p2_cf, name: match.p2_display || match.p2_username, isP1: false }
      ];

      for (const player of players) {
        if (!player.handle) continue;

        let submissions = [];
        try {
          const res = await axios.get(
            `https://codeforces.com/api/user.status?handle=${encodeURIComponent(player.handle)}&from=1&count=10`,
            { timeout: 5000 }
          );
          if (res.data?.status === 'OK') {
            submissions = res.data.result;
          }
        } catch (err) {
          continue;
        }

        for (const sub of submissions) {
          const matchesProblem = problems.find(p => 
            String(p.contestId) === String(sub.problem.contestId) &&
            String(p.index).toUpperCase() === String(sub.problem.index).toUpperCase()
          );

          if (!matchesProblem) continue;

          // Check timestamp (allow 30 seconds buffer for clock drift)
          if (sub.creationTimeSeconds < (matchStartUnix - 30)) continue;

          let cleanVerdict = 'OTHER';
          if (sub.verdict === 'OK') cleanVerdict = 'OK';
          else if (sub.verdict === 'WRONG_ANSWER') cleanVerdict = 'WRONG_ANSWER';
          else if (sub.verdict === 'TIME_LIMIT_EXCEEDED') cleanVerdict = 'TIME_LIMIT_EXCEEDED';
          else if (sub.verdict === 'MEMORY_LIMIT_EXCEEDED') cleanVerdict = 'MEMORY_LIMIT_EXCEEDED';
          else if (sub.verdict === 'COMPILATION_ERROR') cleanVerdict = 'COMPILATION_ERROR';
          else if (sub.verdict === 'RUNTIME_ERROR') cleanVerdict = 'RUNTIME_ERROR';
          else if (sub.verdict === 'TESTING' || !sub.verdict) cleanVerdict = 'TESTING';

          // Check if already in DB and whether verdict changed from TESTING
          const [existing] = await pool.query(
            'SELECT verdict FROM submissions WHERE match_id = ? AND cf_submission_id = ?',
            [match.id, sub.id]
          );

          const isNew = existing.length === 0;
          const verdictChanged = !isNew && existing[0].verdict !== cleanVerdict;

          if (isNew || verdictChanged) {
            await pool.query(
              `INSERT INTO submissions 
                 (match_id, user_id, cf_submission_id, problem_name, verdict, passed_test_count, time_consumed_ms, memory_consumed_bytes, submitted_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, FROM_UNIXTIME(?))
               ON DUPLICATE KEY UPDATE
                 verdict = VALUES(verdict),
                 passed_test_count = VALUES(passed_test_count),
                 time_consumed_ms = VALUES(time_consumed_ms),
                 memory_consumed_bytes = VALUES(memory_consumed_bytes)`,
              [
                match.id,
                player.id,
                sub.id,
                matchesProblem.name || match.problem_name,
                cleanVerdict,
                sub.passedTestCount || 0,
                sub.timeConsumedMillis || 0,
                sub.memoryConsumedBytes || 0,
                sub.creationTimeSeconds
              ]
            );

            console.log(`[SubmissionWatcher] Match #${match.id} | ${player.name} | ${cleanVerdict} (was: ${isNew ? 'NEW' : existing[0].verdict}) on ${matchesProblem.name}`);

            if (this.io) {
              this.io.to(`room_${match.id}`).emit('duel_submission_event', {
                matchId: match.id,
                userId: player.id,
                userName: player.name,
                isP1: player.isP1,
                problemId: matchesProblem.id,
                problemName: matchesProblem.name,
                problemIndex: `${matchesProblem.contestId}${matchesProblem.index}`,
                verdict: cleanVerdict,
                passedTestCount: sub.passedTestCount || 0,
                submissionId: sub.id,
                time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
              });
            }

            // Automatic AI Fair-Play Gate on Accepted Codeforces submissions
            if (cleanVerdict === 'OK') {
              const verKey = `${match.id}_${player.id}`;
              try {
                const fetched = await fairPlayService.fetchCodeforcesSubmissionCode(sub.problem.contestId, sub.id);
                if (fetched.fetched && fetched.code) {
                  const analysis = await fairPlayService.analyzeCode(fetched.code);
                  console.log(`[FairPlay Auto-Check] Match #${match.id} | ${player.name} | ${analysis.verdict} (AI=${(analysis.ai_probability * 100).toFixed(1)}%)`);
                  if (this.io) {
                    this.io.to(`room_${match.id}`).emit('duel_fairplay_event', {
                      matchId: match.id,
                      userId: player.id,
                      userName: player.name,
                      submissionId: sub.id,
                      ...analysis
                    });
                  }
                  if (analysis.verdict === 'AI_GENERATED' && analysis.ai_probability >= 0.70) {
                    await this.concludeByAiCheat(match.id, player.id, analysis);
                    return;
                  } else {
                    this.pendingVerifications.delete(verKey);
                    this.verifiedSolves.add(verKey);
                  }
                } else {
                  // Cloudflare blocks server-side HTML scraping of CF submission source:
                  // Hold win declaration in Pending Fair-Play Verification until solver verifies via AWS SageMaker!
                  if (!this.verifiedSolves.has(verKey)) {
                    const payload = {
                      matchId: match.id,
                      userId: player.id,
                      userName: player.name,
                      submissionId: sub.id,
                      problemName: matchesProblem.name || match.problem_name,
                      reason: fetched.reason || 'cf_source_protected'
                    };
                    this.pendingVerifications.set(verKey, payload);
                    if (this.io) {
                      this.io.to(`room_${match.id}`).emit('fairplay_verification_required', payload);
                    }
                    console.log(`[FairPlay Gate] Match #${match.id} | Holding win for ${player.name} pending SageMaker verification`);
                  }
                }
              } catch (fpErr) {
                console.warn(`[FairPlay Auto-Check Warning] Match #${match.id}:`, fpErr.message);
                if (!this.verifiedSolves.has(verKey)) {
                  const payload = {
                    matchId: match.id,
                    userId: player.id,
                    userName: player.name,
                    submissionId: sub.id,
                    problemName: matchesProblem.name || match.problem_name,
                    reason: 'verification_required'
                  };
                  this.pendingVerifications.set(verKey, payload);
                  if (this.io) {
                    this.io.to(`room_${match.id}`).emit('fairplay_verification_required', payload);
                  }
                }
              }
            }
          }
        }
      }

      await this.evaluateMatchWinner(match, problems);

    } catch (err) {
      console.error(`[SubmissionWatcher Match #${match.id} Error]`, err.message);
    }
  }

  async evaluateMatchWinner(match, problems) {
    const [accepted] = await pool.query(
      `SELECT DISTINCT user_id, problem_name FROM submissions WHERE match_id = ? AND verdict = 'OK'`,
      [match.id]
    );

    const p1PendingFp = this.pendingVerifications.has(`${match.id}_${match.player1_id}`) && !this.verifiedSolves.has(`${match.id}_${match.player1_id}`);
    const p2PendingFp = this.pendingVerifications.has(`${match.id}_${match.player2_id}`) && !this.verifiedSolves.has(`${match.id}_${match.player2_id}`);

    const p1Solved = p1PendingFp ? 0 : accepted.filter(a => a.user_id === match.player1_id).length;
    const p2Solved = p2PendingFp ? 0 : accepted.filter(a => a.user_id === match.player2_id).length;
    const totalProblems = problems.length || 1;

    let winnerId = null;
    let winnerName = null;
    let loserId = null;
    let loserName = null;
    let isP1Winner = false;

    if (totalProblems === 1) {
      if (p1Solved >= 1 && p2Solved < 1) {
        winnerId = match.player1_id;
        winnerName = match.p1_display || match.p1_username;
        loserId = match.player2_id;
        loserName = match.p2_display || match.p2_username;
        isP1Winner = true;
      } else if (p2Solved >= 1 && p1Solved < 1) {
        winnerId = match.player2_id;
        winnerName = match.p2_display || match.p2_username;
        loserId = match.player1_id;
        loserName = match.p1_display || match.p1_username;
        isP1Winner = false;
      } else if (p1Solved >= 1 && p2Solved >= 1) {
        const [firstSolve] = await pool.query(
          `SELECT user_id FROM submissions WHERE match_id = ? AND verdict = 'OK' ORDER BY submitted_at ASC LIMIT 1`,
          [match.id]
        );
        if (firstSolve.length > 0) {
          winnerId = firstSolve[0].user_id;
          isP1Winner = winnerId === match.player1_id;
          winnerName = isP1Winner ? (match.p1_display || match.p1_username) : (match.p2_display || match.p2_username);
          loserId = isP1Winner ? match.player2_id : match.player1_id;
          loserName = isP1Winner ? (match.p2_display || match.p2_username) : (match.p1_display || match.p1_username);
        }
      }
    } else {
      if (p1Solved >= totalProblems) {
        winnerId = match.player1_id;
        winnerName = match.p1_display || match.p1_username;
        loserId = match.player2_id;
        loserName = match.p2_display || match.p2_username;
        isP1Winner = true;
      } else if (p2Solved >= totalProblems) {
        winnerId = match.player2_id;
        winnerName = match.p2_display || match.p2_username;
        loserId = match.player1_id;
        loserName = match.p1_display || match.p1_username;
        isP1Winner = false;
      }
    }

    // Check if time expired
    const matchStartUnix = Math.floor(new Date(match.start_time).getTime() / 1000);
    const isTimeExpired = (matchStartUnix + (match.duration_seconds || 900)) <= Math.floor(Date.now() / 1000);

    if (!winnerId && isTimeExpired) {
      if (p1Solved > p2Solved) {
        winnerId = match.player1_id;
        winnerName = match.p1_display || match.p1_username;
        loserId = match.player2_id;
        loserName = match.p2_display || match.p2_username;
        isP1Winner = true;
      } else if (p2Solved > p1Solved) {
        winnerId = match.player2_id;
        winnerName = match.p2_display || match.p2_username;
        loserId = match.player1_id;
        loserName = match.p1_display || match.p1_username;
        isP1Winner = false;
      } else {
        // Conclude as draw
        await pool.query('UPDATE matches SET result = "draw", end_time = NOW() WHERE id = ?', [match.id]);
        if (this.io) {
          this.io.to(`room_${match.id}`).emit('duel_concluded', {
            matchId: match.id,
            isDraw: true,
            winnerId: null,
            message: 'انتهى الوقت بالتعادل بين المتنافسين!'
          });
        }
        return;
      }
    }

    if (winnerId) {
      console.log(`[SubmissionWatcher] Match #${match.id} concluded! Winner: ${winnerName} (ID: ${winnerId})`);

      const resultType = isP1Winner ? 'win_p1' : 'win_p2';
      let delta1 = 0;
      let delta2 = 0;

      if (match.is_ranked) {
        const elo = eloService.calculateEloChange(match.p1_rating, match.p2_rating, isP1Winner ? 1 : 0);
        delta1 = elo.deltaA;
        delta2 = elo.deltaB;

        await pool.query(
          'UPDATE users SET duel_rating = ?, peak_duel_rating = GREATEST(COALESCE(peak_duel_rating, 1200), ?) WHERE id = ?',
          [elo.newRatingA, elo.newRatingA, match.player1_id]
        );
        await pool.query(
          'UPDATE users SET duel_rating = ?, peak_duel_rating = GREATEST(COALESCE(peak_duel_rating, 1200), ?) WHERE id = ?',
          [elo.newRatingB, elo.newRatingB, match.player2_id]
        );

        await pool.query('INSERT INTO rating_history (user_id, match_id, old_rating, new_rating) VALUES (?, ?, ?, ?)', [match.player1_id, match.id, match.p1_rating, elo.newRatingA]);
        await pool.query('INSERT INTO rating_history (user_id, match_id, old_rating, new_rating) VALUES (?, ?, ?, ?)', [match.player2_id, match.id, match.p2_rating, elo.newRatingB]);
      }

      // Award +10 XP to winner and -10 XP to loser (clamped to >= 0)
      if (winnerId) {
        await pool.query('UPDATE users SET xp = xp + 10 WHERE id = ?', [winnerId]);
      }
      if (loserId) {
        await pool.query('UPDATE users SET xp = GREATEST(0, CAST(xp AS SIGNED) - 10) WHERE id = ?', [loserId]);
      }

      await pool.query(
        `UPDATE matches SET winner_id = ?, result = ?, end_time = NOW(), player1_rating_delta = ?, player2_rating_delta = ? WHERE id = ?`,
        [winnerId, resultType, delta1, delta2, match.id]
      );

      if (this.io) {
        this.io.to(`room_${match.id}`).emit('duel_concluded', {
          matchId: match.id,
          winnerId,
          winnerName,
          loserId,
          loserName,
          isP1Winner,
          delta1,
          delta2,
          winnerRatingDelta: isP1Winner ? delta1 : delta2,
          loserRatingDelta: isP1Winner ? delta2 : delta1,
          winnerXpDelta: 10,
          loserXpDelta: -10
        });
      }
    }
  }

  /**
   * Conclude a duel immediately when one player leaves / forfeits
   * The remaining player is awarded the WIN and the forfeiting player is marked as LOSER.
   */
  async concludeByForfeit(matchId, forfeitingUserId, customIo = null) {
    const io = customIo || this.io;
    try {
      const [matches] = await pool.query(
        `SELECT m.*, 
                u1.cf_handle AS p1_cf, u1.display_name AS p1_display, u1.username AS p1_username, u1.duel_rating AS p1_rating,
                u2.cf_handle AS p2_cf, u2.display_name AS p2_display, u2.username AS p2_username, u2.duel_rating AS p2_rating
         FROM matches m
         JOIN users u1 ON m.player1_id = u1.id
         LEFT JOIN users u2 ON m.player2_id = u2.id
         WHERE m.id = ?`,
        [matchId]
      );

      if (matches.length === 0) return null;
      const match = matches[0];

      // If already finished, return existing state
      if (match.result !== 'in_progress' && match.winner_id) {
        return match;
      }

      // If there's no opponent, it's not a concluded match against someone
      if (!match.player2_id) {
        return null;
      }

      const isP1Forfeiting = match.player1_id === forfeitingUserId;
      const winnerId = isP1Forfeiting ? match.player2_id : match.player1_id;
      const loserId = forfeitingUserId;
      const isP1Winner = winnerId === match.player1_id;

      const winnerName = isP1Winner ? (match.p1_display || match.p1_username) : (match.p2_display || match.p2_username);
      const loserName = isP1Winner ? (match.p2_display || match.p2_username) : (match.p1_display || match.p1_username);
      const resultType = isP1Winner ? 'win_p1' : 'win_p2';

      let delta1 = 0;
      let delta2 = 0;

      if (match.is_ranked) {
        const elo = eloService.calculateEloChange(match.p1_rating, match.p2_rating, isP1Winner ? 1 : 0);
        delta1 = elo.deltaA;
        delta2 = elo.deltaB;

        await pool.query(
          'UPDATE users SET duel_rating = ?, peak_duel_rating = GREATEST(COALESCE(peak_duel_rating, 1200), ?) WHERE id = ?',
          [elo.newRatingA, elo.newRatingA, match.player1_id]
        );
        await pool.query(
          'UPDATE users SET duel_rating = ?, peak_duel_rating = GREATEST(COALESCE(peak_duel_rating, 1200), ?) WHERE id = ?',
          [elo.newRatingB, elo.newRatingB, match.player2_id]
        );

        await pool.query('INSERT INTO rating_history (user_id, match_id, old_rating, new_rating) VALUES (?, ?, ?, ?)', [match.player1_id, match.id, match.p1_rating, elo.newRatingA]);
        await pool.query('INSERT INTO rating_history (user_id, match_id, old_rating, new_rating) VALUES (?, ?, ?, ?)', [match.player2_id, match.id, match.p2_rating, elo.newRatingB]);
      }

      // Award +10 XP to winner and -10 XP to loser
      if (winnerId) {
        await pool.query('UPDATE users SET xp = xp + 10 WHERE id = ?', [winnerId]);
      }
      if (loserId) {
        await pool.query('UPDATE users SET xp = GREATEST(0, CAST(xp AS SIGNED) - 10) WHERE id = ?', [loserId]);
      }

      await pool.query(
        `UPDATE matches SET winner_id = ?, result = ?, end_time = NOW(), player1_rating_delta = ?, player2_rating_delta = ? WHERE id = ?`,
        [winnerId, resultType, delta1, delta2, match.id]
      );

      const outcome = {
        matchId: match.id,
        winnerId,
        winnerName,
        loserId,
        loserName,
        isP1Winner,
        isForfeit: true,
        delta1,
        delta2,
        winnerRatingDelta: isP1Winner ? delta1 : delta2,
        loserRatingDelta: isP1Winner ? delta2 : delta1,
        winnerXpDelta: 10,
        loserXpDelta: -10,
        message: `🏆 فوز بالانسحاب! غادر ${loserName} الغرفة وأصبح ${winnerName} هو الفائز بالمبارزة!`
      };

      if (io) {
        io.to(`room_${match.id}`).emit('duel_concluded', outcome);
        io.to(`ranked_room_${match.id}`).emit('ranked_duel_concluded', outcome);
        io.to(`room_${match.id}`).emit('new_chat_message', {
          sender: 'System',
          text: `🏆 انتهت المبارزة بالانسحاب: فاز ${winnerName} بعد مغادرة ${loserName} للغرفة.`,
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        });
      }

      console.log(`[SubmissionWatcher] Match #${match.id} concluded by forfeit: Winner ${winnerName}, Loser ${loserName}`);
      return outcome;
    } catch (err) {
      console.error('[concludeByForfeit Error]', err);
      return null;
    }
  }

  /**
   * Conclude a duel immediately when AI Fair-Play detects AI-generated code.
   * The player who used AI loses immediately, and the opponent wins!
   */
  async concludeByAiCheat(matchId, cheaterUserId, aiAnalysis = {}, customIo = null, allowOverturn = true) {
    const io = customIo || this.io;
    try {
      const [matches] = await pool.query(
        `SELECT m.*,
                u1.cf_handle AS p1_cf, u1.display_name AS p1_display, u1.username AS p1_username, u1.duel_rating AS p1_rating,
                u2.cf_handle AS p2_cf, u2.display_name AS p2_display, u2.username AS p2_username, u2.duel_rating AS p2_rating
         FROM matches m
         JOIN users u1 ON m.player1_id = u1.id
         LEFT JOIN users u2 ON m.player2_id = u2.id
         WHERE m.id = ?`,
        [matchId]
      );

      if (matches.length === 0) return null;
      const match = matches[0];
      if (!allowOverturn && match.result !== 'in_progress' && match.winner_id) return match;
      if (!match.player2_id) return null;

      const isP1Cheater = Number(match.player1_id) === Number(cheaterUserId);
      const winnerId = isP1Cheater ? match.player2_id : match.player1_id;
      const loserId = cheaterUserId;
      const isP1Winner = Number(winnerId) === Number(match.player1_id);

      const winnerName = isP1Winner ? (match.p1_display || match.p1_username) : (match.p2_display || match.p2_username);
      const loserName = isP1Winner ? (match.p2_display || match.p2_username) : (match.p1_display || match.p1_username);
      const resultType = isP1Winner ? 'win_p1' : 'win_p2';

      let delta1 = 0;
      let delta2 = 0;

      if (match.is_ranked) {
        const elo = eloService.calculateEloChange(match.p1_rating, match.p2_rating, isP1Winner ? 1 : 0);
        delta1 = elo.deltaA;
        delta2 = elo.deltaB;

        await pool.query(
          'UPDATE users SET duel_rating = ?, peak_duel_rating = GREATEST(COALESCE(peak_duel_rating, 1200), ?) WHERE id = ?',
          [elo.newRatingA, elo.newRatingA, match.player1_id]
        );
        await pool.query(
          'UPDATE users SET duel_rating = ?, peak_duel_rating = GREATEST(COALESCE(peak_duel_rating, 1200), ?) WHERE id = ?',
          [elo.newRatingB, elo.newRatingB, match.player2_id]
        );
        await pool.query('INSERT INTO rating_history (user_id, match_id, old_rating, new_rating) VALUES (?, ?, ?, ?)', [match.player1_id, match.id, match.p1_rating, elo.newRatingA]);
        await pool.query('INSERT INTO rating_history (user_id, match_id, old_rating, new_rating) VALUES (?, ?, ?, ?)', [match.player2_id, match.id, match.p2_rating, elo.newRatingB]);
      }

      if (winnerId) {
        await pool.query('UPDATE users SET xp = xp + 10 WHERE id = ?', [winnerId]);
      }
      if (loserId) {
        await pool.query('UPDATE users SET xp = GREATEST(0, CAST(xp AS SIGNED) - 10) WHERE id = ?', [loserId]);
      }

      await pool.query(
        `UPDATE matches SET winner_id = ?, result = ?, end_time = NOW(), player1_rating_delta = ?, player2_rating_delta = ? WHERE id = ?`,
        [winnerId, resultType, delta1, delta2, match.id]
      );

      const aiPct = Math.round((aiAnalysis.ai_probability || 0.9) * 100);
      const outcome = {
        matchId: match.id,
        winnerId,
        winnerName,
        loserId,
        loserName,
        isP1Winner,
        isAiCheat: true,
        cheaterId: loserId,
        cheaterName: loserName,
        aiProbability: aiAnalysis.ai_probability ?? 0.9,
        aiProbabilityPct: aiPct,
        fairplayTrustScore: aiAnalysis.fairplay_trust_score ?? (100 - aiPct),
        delta1,
        delta2,
        winnerRatingDelta: isP1Winner ? delta1 : delta2,
        loserRatingDelta: isP1Winner ? delta2 : delta1,
        winnerXpDelta: 10,
        loserXpDelta: -10,
        message: `🛡️ تم إنهاء المبارزة فوراً! كشف نظام AI Fair-Play استخدام ${loserName} لكود مولّد بالذكاء الاصطناعي (${aiPct}%) وتم احتساب الفوز لـ ${winnerName}!`
      };

      if (io) {
        io.to(`room_${match.id}`).emit('duel_concluded', outcome);
        io.to(`ranked_room_${match.id}`).emit('ranked_duel_concluded', outcome);
        io.to(`room_${match.id}`).emit('new_chat_message', {
          sender: 'AI Fair-Play',
          text: `🚨 تم إقصاء ${loserName} لاستخدام كود AI (${aiPct}%) وفوز ${winnerName} رسمياً!`,
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        });
      }

      console.log(`[FairPlay Disqualification] Match #${match.id} | Cheater: ${loserName} (${aiPct}% AI) -> Winner: ${winnerName}`);
      return outcome;
    } catch (err) {
      console.error('[concludeByAiCheat Error]', err);
      return null;
    }
  }

  /**
   * Mark a player's pending Accepted submission as Fair-Play VERIFIED (Human)
   * and immediately evaluate/conclude the duel in their favor!
   */
  async markFairPlayVerifiedAndConclude(matchId, userId, aiAnalysis = {}, customIo = null) {
    const verKey = `${matchId}_${userId}`;
    this.pendingVerifications.delete(verKey);
    this.verifiedSolves.add(verKey);
    if (customIo && !this.io) this.io = customIo;

    try {
      const [matches] = await pool.query(
        `SELECT m.*,
                u1.cf_handle AS p1_cf, u1.display_name AS p1_display, u1.username AS p1_username, u1.duel_rating AS p1_rating,
                u2.cf_handle AS p2_cf, u2.display_name AS p2_display, u2.username AS p2_username, u2.duel_rating AS p2_rating
         FROM matches m
         JOIN users u1 ON m.player1_id = u1.id
         JOIN users u2 ON m.player2_id = u2.id
         WHERE m.id = ? AND m.result = 'in_progress'`,
        [matchId]
      );
      if (matches.length === 0) return false;
      const match = matches[0];
      let problems = [];
      try {
        problems = typeof match.problem_tags === 'string' ? JSON.parse(match.problem_tags) : (match.problem_tags || []);
      } catch (e) {
        problems = [{ id: 'p_1', name: match.problem_name, contestId: match.cf_contest_id, index: match.cf_index }];
      }
      await this.evaluateMatchWinner(match, problems);
      return true;
    } catch (err) {
      console.error('[markFairPlayVerifiedAndConclude Error]', err);
      return false;
    }
  }

  // =========================================================================
  // TEAM DUELS LIVE SUBMISSION WATCHER & WINNER EVALUATION
  // =========================================================================
  async checkAllActiveTeamDuels() {
    try {
      const [duels] = await pool.query(
        `SELECT * FROM team_duels 
         WHERE result = 'in_progress' 
           AND start_time IS NOT NULL`
      );

      for (const duel of duels) {
        await this.checkTeamDuelSubmissions(duel);
      }
    } catch (e) {
      console.error('[SubmissionWatcher TeamDuels Error]', e.message);
    }
  }

  async checkTeamDuelSubmissions(duel) {
    try {
      let problems = [];
      try {
        problems = typeof duel.problems === 'string' ? JSON.parse(duel.problems) : (duel.problems || []);
      } catch (e) { problems = []; }

      if (!Array.isArray(problems) || problems.length === 0) return;

      const duelStartUnix = Math.floor(new Date(duel.start_time).getTime() / 1000);

      // Parse custom team names
      let customTeamNames = [];
      try {
        customTeamNames = typeof duel.team_names === 'string' ? JSON.parse(duel.team_names) : (duel.team_names || []);
      } catch (e) { customTeamNames = []; }
      const defaultTeamNames = ['فريق ألفا (Alpha)', 'فريق بيتا (Beta)', 'فريق جاما (Gamma)', 'فريق دلتا (Delta)'];

      // Fetch all playing members
      const [members] = await pool.query(
        `SELECT tm.team_idx, tm.user_id, u.cf_handle, u.display_name, u.username
         FROM team_duel_members tm
         JOIN users u ON tm.user_id = u.id
         WHERE tm.team_duel_id = ? AND tm.team_idx >= 0`,
        [duel.id]
      );

      for (const member of members) {
        if (!member.cf_handle) continue;

        let submissions = [];
        try {
          const res = await axios.get(
            `https://codeforces.com/api/user.status?handle=${encodeURIComponent(member.cf_handle)}&from=1&count=10`,
            { timeout: 5000 }
          );
          if (res.data?.status === 'OK') {
            submissions = res.data.result;
          }
        } catch (err) {
          continue;
        }

        for (const sub of submissions) {
          const matchesProblem = problems.find(p =>
            String(p.contestId) === String(sub.problem.contestId) &&
            String(p.index).toUpperCase() === String(sub.problem.index).toUpperCase()
          );

          if (!matchesProblem) continue;

          // Check timestamp (allow 30 seconds buffer for clock drift)
          if (sub.creationTimeSeconds < (duelStartUnix - 30)) continue;

          const pIndex = `${matchesProblem.contestId}${matchesProblem.index}`.toUpperCase();

          let cleanVerdict = 'OTHER';
          if (sub.verdict === 'OK') cleanVerdict = 'OK';
          else if (sub.verdict === 'WRONG_ANSWER') cleanVerdict = 'WRONG_ANSWER';
          else if (sub.verdict === 'TIME_LIMIT_EXCEEDED') cleanVerdict = 'TIME_LIMIT_EXCEEDED';
          else if (sub.verdict === 'MEMORY_LIMIT_EXCEEDED') cleanVerdict = 'MEMORY_LIMIT_EXCEEDED';
          else if (sub.verdict === 'COMPILATION_ERROR') cleanVerdict = 'COMPILATION_ERROR';
          else if (sub.verdict === 'RUNTIME_ERROR') cleanVerdict = 'RUNTIME_ERROR';
          else if (sub.verdict === 'TESTING' || !sub.verdict) cleanVerdict = 'TESTING';

          // Record in team_duel_submissions
          await pool.query(
            `INSERT INTO team_duel_submissions
               (team_duel_id, team_idx, user_id, cf_submission_id, problem_index, problem_name, verdict, passed_test_count, time_consumed_ms, memory_consumed_bytes, submitted_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, FROM_UNIXTIME(?))
             ON DUPLICATE KEY UPDATE
               verdict = VALUES(verdict),
               passed_test_count = VALUES(passed_test_count),
               time_consumed_ms = VALUES(time_consumed_ms),
               memory_consumed_bytes = VALUES(memory_consumed_bytes)`,
            [
              duel.id,
              member.team_idx,
              member.user_id,
              sub.id,
              pIndex,
              matchesProblem.name,
              cleanVerdict,
              sub.passedTestCount || 0,
              sub.timeConsumedMillis || 0,
              sub.memoryConsumedBytes || 0,
              sub.creationTimeSeconds
            ]
          );

          // If OK: Require Fair-Play verification before recording team solve!
          if (cleanVerdict === 'OK') {
            const teamVerKey = `team_${duel.id}_${member.user_id}_${pIndex}`;
            const [alreadyRecorded] = await pool.query(
              'SELECT id FROM team_duel_solves WHERE team_duel_id = ? AND team_idx = ? AND problem_index = ?',
              [duel.id, member.team_idx, pIndex]
            );
            if (alreadyRecorded.length === 0 && !this.verifiedSolves.has(teamVerKey)) {
              const teamName = customTeamNames[member.team_idx] || defaultTeamNames[member.team_idx] || `الفريق ${member.team_idx + 1}`;
              const playerName = member.display_name || member.username;
              const payload = {
                teamDuelId: duel.id,
                teamIdx: member.team_idx,
                teamName,
                userId: member.user_id,
                userName: playerName,
                problemIndex: pIndex,
                problemName: matchesProblem.name,
                submissionId: sub.id,
                creationTimeSeconds: sub.creationTimeSeconds
              };
              this.pendingVerifications.set(teamVerKey, payload);
              if (this.io) {
                this.io.to(`team_room_${duel.id}`).emit('team_fairplay_verification_required', payload);
              }
              console.log(`[Team FairPlay Gate] Duel #${duel.id} | Holding solve on ${matchesProblem.name} by ${playerName} pending SageMaker check`);
              continue;
            }
          }
        }
      }

      // Evaluate winner
      await this.evaluateTeamDuelWinner(duel, problems, customTeamNames, defaultTeamNames);

    } catch (err) {
      console.error(`[checkTeamDuelSubmissions Error #${duel.id}]`, err.message);
    }
  }

  async verifyTeamFairPlay(teamDuelId, userId, problemIndex, code, customIo = null) {
    const io = customIo || this.io;
    const analysis = await fairPlayService.analyzeCode(code);

    // Find pending solve matching this teamDuelId + userId (and optional problemIndex)
    let pendingKey = null;
    let pending = null;
    for (const [k, v] of this.pendingVerifications.entries()) {
      if (k.startsWith(`team_${teamDuelId}_${userId}_`)) {
        if (!problemIndex || String(v.problemIndex) === String(problemIndex)) {
          pendingKey = k;
          pending = v;
          break;
        }
      }
    }

    const [[duel]] = await pool.query('SELECT * FROM team_duels WHERE id = ?', [teamDuelId]);
    if (!duel) throw new Error('مبارزة الفرق غير موجودة.');

    let problems = [];
    try { problems = typeof duel.problems_json === 'string' ? JSON.parse(duel.problems_json) : (duel.problems_json || []); } catch (e) {}
    let customTeamNames = [];
    try { customTeamNames = typeof duel.team_names_json === 'string' ? JSON.parse(duel.team_names_json) : (duel.team_names_json || []); } catch (e) {}
    const defaultTeamNames = ['Alpha', 'Beta', 'Gamma', 'Delta'];

    if (pendingKey) this.pendingVerifications.delete(pendingKey);

    // If AI_GENERATED -> Disqualify the cheating team and award win to the opposing team!
    if (analysis.verdict === 'AI_GENERATED' && analysis.ai_probability >= 0.55) {
      const aiPct = Math.round(analysis.ai_probability * 100);
      const cheaterTeamIdx = pending ? pending.teamIdx : 0;
      const winnerTeamIdx = cheaterTeamIdx === 0 ? 1 : 0;
      const cheaterTeamName = customTeamNames[cheaterTeamIdx] || defaultTeamNames[cheaterTeamIdx] || `الفريق ${cheaterTeamIdx + 1}`;
      const winnerTeamName = customTeamNames[winnerTeamIdx] || defaultTeamNames[winnerTeamIdx] || `الفريق ${winnerTeamIdx + 1}`;
      const cheaterName = pending?.userName || 'اللاعب';

      await pool.query(
        'UPDATE team_duels SET result = "completed", winner_team_idx = ?, end_time = NOW() WHERE id = ?',
        [winnerTeamIdx, teamDuelId]
      );

      const outcome = {
        teamDuelId: Number(teamDuelId),
        winnerTeamIdx,
        winnerTeamName,
        cheaterTeamIdx,
        cheaterTeamName,
        cheaterName,
        isAiCheat: true,
        aiProbabilityPct: aiPct,
        message: `🛡️ تم إنهاء مبارزة الفرق! كشف نظام AI Fair-Play استخدام ${cheaterName} (${cheaterTeamName}) لكود AI (${aiPct}%) وتم احتساب الفوز لفريق ${winnerTeamName}!`
      };

      if (io) {
        io.to(`team_room_${teamDuelId}`).emit('team_duel_concluded', outcome);
      }
      await this.broadcastTeamDuelState(teamDuelId);
      return { analysis, disqualified: true, outcome };
    }

    // HUMAN_WRITTEN -> Record the solve and evaluate team winner!
    if (pending) {
      this.verifiedSolves.add(pendingKey);
      const [insertResult] = await pool.query(
        `INSERT IGNORE INTO team_duel_solves
           (team_duel_id, team_idx, user_id, problem_index, problem_name, cf_submission_id, solved_at)
         VALUES (?, ?, ?, ?, ?, ?, FROM_UNIXTIME(?))`,
        [
          duel.id,
          pending.teamIdx,
          pending.userId,
          pending.problemIndex,
          pending.problemName,
          pending.submissionId,
          pending.creationTimeSeconds || Math.floor(Date.now() / 1000)
        ]
      );
      if (insertResult.affectedRows > 0 && io) {
        io.to(`team_room_${duel.id}`).emit('team_duel_problem_solved', {
          teamDuelId: duel.id,
          teamIdx: pending.teamIdx,
          teamName: pending.teamName,
          userId: pending.userId,
          userName: pending.userName,
          problemIndex: pending.problemIndex,
          problemName: pending.problemName
        });
      }
      await this.broadcastTeamDuelState(duel.id);
      await this.evaluateTeamDuelWinner(duel, problems, customTeamNames, defaultTeamNames);
    }

    return { analysis, disqualified: false, verified: true };
  }

  async evaluateTeamDuelWinner(duel, problems, customTeamNames, defaultTeamNames) {
    try {
      const [[currentDuel]] = await pool.query('SELECT * FROM team_duels WHERE id = ?', [duel.id]);
      if (!currentDuel || currentDuel.result !== 'in_progress') return;

      const totalProblems = problems.length || 1;
      const teamCount = currentDuel.team_count || 2;

      // Query solves per team
      const [solves] = await pool.query(
        `SELECT team_idx, problem_index, user_id, solved_at 
         FROM team_duel_solves 
         WHERE team_duel_id = ? 
         ORDER BY solved_at ASC`,
        [duel.id]
      );

      const solvesByTeam = {};
      const lastSolveTimeByTeam = {};
      for (let i = 0; i < teamCount; i++) {
        solvesByTeam[i] = new Set();
        lastSolveTimeByTeam[i] = 0;
      }

      for (const s of solves) {
        if (solvesByTeam[s.team_idx]) {
          solvesByTeam[s.team_idx].add(s.problem_index);
          const tMs = new Date(s.solved_at).getTime();
          if (tMs > lastSolveTimeByTeam[s.team_idx]) {
            lastSolveTimeByTeam[s.team_idx] = tMs;
          }
        }
      }

      let winningTeamIdx = null;
      let winReason = '';

      // 1. Check if any team solved ALL problems in the duel
      for (let i = 0; i < teamCount; i++) {
        if (solvesByTeam[i].size >= totalProblems) {
          winningTeamIdx = i;
          winReason = 'solved_all';
          break;
        }
      }

      // 2. Check if duel duration has expired
      const duelStartUnix = Math.floor(new Date(currentDuel.start_time).getTime() / 1000);
      const isTimeExpired = (duelStartUnix + (currentDuel.duration_seconds || 3600)) <= Math.floor(Date.now() / 1000);

      if (winningTeamIdx === null && isTimeExpired) {
        let maxSolves = -1;
        let candidateTeams = [];

        for (let i = 0; i < teamCount; i++) {
          const count = solvesByTeam[i].size;
          if (count > maxSolves) {
            maxSolves = count;
            candidateTeams = [i];
          } else if (count === maxSolves && count > 0) {
            candidateTeams.push(i);
          }
        }

        if (maxSolves > 0) {
          if (candidateTeams.length === 1) {
            winningTeamIdx = candidateTeams[0];
            winReason = 'most_problems_at_time_limit';
          } else {
            // Tiebreak: earlier last solve wins
            candidateTeams.sort((a, b) => lastSolveTimeByTeam[a] - lastSolveTimeByTeam[b]);
            winningTeamIdx = candidateTeams[0];
            winReason = 'faster_time_tiebreak';
          }
        } else {
          winReason = 'draw_no_solves';
        }
      }

      if (winningTeamIdx !== null || (isTimeExpired && winReason === 'draw_no_solves')) {
        const isDraw = winningTeamIdx === null;
        const winnerTeamName = !isDraw
          ? (customTeamNames[winningTeamIdx] || defaultTeamNames[winningTeamIdx] || `الفريق ${winningTeamIdx + 1}`)
          : null;

        await pool.query(
          `UPDATE team_duels 
           SET result = 'completed', 
               winner_team_idx = ?, 
               end_time = NOW() 
           WHERE id = ?`,
          [winningTeamIdx, duel.id]
        );

        console.log(`[TeamDuel Concluded] Duel #${duel.id} completed! Winner: ${winnerTeamName || 'تعادل'} (Reason: ${winReason})`);

        const victoryMsg = isDraw
          ? 'انتهى وقت المبارزة بالتعادل بين الفرق المشاركة!'
          : `🏆 ألف مبروك! انتهت المبارزة بفوز فريق "${winnerTeamName}" (${winReason === 'solved_all' ? 'أكمل حل جميع المسائل!' : 'أكثر الفرق حلاً للمسائل'})`;

        await pool.query(
          `INSERT INTO team_duel_messages (team_duel_id, team_idx, sender_name, message)
           VALUES (?, -1, 'System', ?)`,
          [duel.id, victoryMsg]
        );

        if (this.io) {
          this.io.to(`team_room_${duel.id}`).emit('team_duel_new_chat', {
            sender: 'System',
            text: victoryMsg,
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            teamIdx: -1
          });

          this.io.to(`team_room_${duel.id}`).emit('team_duel_concluded', {
            teamDuelId: duel.id,
            winnerTeamIdx: winningTeamIdx,
            winnerTeamName,
            isDraw,
            message: victoryMsg
          });
        }

        await this.broadcastTeamDuelState(duel.id);
      }

    } catch (err) {
      console.error(`[evaluateTeamDuelWinner Error #${duel.id}]`, err.message);
    }
  }

  async broadcastTeamDuelState(duelId) {
    if (!this.io) return;
    try {
      const teamDuelController = require('../controllers/teamDuelController');
      const mockReq = { params: { id: duelId } };
      const mockRes = {
        json: (data) => {
          this.io.to(`team_room_${duelId}`).emit('team_duel_state_updated', data);
        },
        status: () => mockRes
      };
      await teamDuelController.getTeamDuelDetails(mockReq, mockRes);
    } catch (e) {
      console.error('[broadcastTeamDuelState Error]', e.message);
    }
  }
}

module.exports = new SubmissionWatcher();

