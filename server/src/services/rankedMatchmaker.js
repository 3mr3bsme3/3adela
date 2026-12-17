const pool = require('../config/db');
const fairPlayService = require('./fairPlayService');

/**
 * In-memory ranked duel matchmaking queue
 * Each entry: { userId, username, displayName, cfHandle, rating, rankedPoints, socket, readyAt }
 */
const MAX_RATING_DIFF = 300;

class RankedMatchmaker {
  constructor() {
    this.queue = []; // Array of queued players
    this.io = null;
    this.pendingVerifications = new Map();
    this.verifiedSolves = new Set();
  }

  setIo(io) {
    this.io = io;
  }

  /**
   * Add a player to the matchmaking queue
   */
  async addToQueue(userId, userInfo, socket) {
    // Remove any existing entry for this user (reconnect safety)
    this.removeFromQueue(userId);

    const entry = {
      userId,
      username: userInfo.username,
      displayName: userInfo.displayName || userInfo.username,
      cfHandle: userInfo.cfHandle,
      rating: userInfo.rating || 1200,
      rankedPoints: userInfo.rankedPoints || 0,
      avatarUrl: userInfo.avatarUrl || null,
      socket,
      readyAt: Date.now()
    };

    this.queue.push(entry);
    console.log(`[RankedMatchmaker] Player ${entry.displayName} (rating: ${entry.rating}) joined queue. Queue size: ${this.queue.length}`);

    // Try to find a match
    return this.attemptMatch(entry);
  }

  /**
   * Remove a player from the queue
   */
  removeFromQueue(userId) {
    const idx = this.queue.findIndex(e => e.userId === userId);
    if (idx !== -1) {
      this.queue.splice(idx, 1);
      console.log(`[RankedMatchmaker] Player ${userId} removed from queue. Queue size: ${this.queue.length}`);
      return true;
    }
    return false;
  }

  /**
   * Check if a player is in the queue
   */
  isInQueue(userId) {
    return this.queue.some(e => e.userId === userId);
  }

  /**
   * Try to find a suitable opponent for the newly queued player
   * Returns matched pair or null
   */
  async attemptMatch(newEntry) {
    // Look for the closest-rating opponent (within MAX_RATING_DIFF)
    let bestMatch = null;
    let smallestDiff = Infinity;

    for (const candidate of this.queue) {
      if (candidate.userId === newEntry.userId) continue;

      const diff = Math.abs(candidate.rating - newEntry.rating);
      if (diff <= MAX_RATING_DIFF && diff < smallestDiff) {
        smallestDiff = diff;
        bestMatch = candidate;
      }
    }

    if (!bestMatch) {
      return null; // Stay in queue, keep searching
    }

    // Remove both from queue
    this.removeFromQueue(newEntry.userId);
    this.removeFromQueue(bestMatch.userId);

    // Create the ranked duel
    try {
      const match = await this.createRankedDuel(newEntry, bestMatch);
      return match;
    } catch (err) {
      console.error('[RankedMatchmaker] Failed to create ranked duel:', err.message);
      // Put them back in queue on failure
      this.queue.push(newEntry);
      this.queue.push(bestMatch);
      return null;
    }
  }

  /**
   * Pick a problem for ranked duel based on average rating
   */
  async pickProblem(avgRating) {
    // Target a problem rated 100-200 above average as challenge
    const targetRating = Math.round(avgRating / 100) * 100 + 100;
    const minRating = targetRating - 200;
    const maxRating = targetRating + 200;

    try {
      const [problems] = await pool.query(
        `SELECT * FROM problems 
         WHERE rating BETWEEN ? AND ? 
         AND rating IS NOT NULL
         ORDER BY RAND() 
         LIMIT 1`,
        [minRating, maxRating]
      );

      if (problems.length > 0) {
        const p = problems[0];
        return {
          id: p.id,
          name: p.name,
          contestId: p.contest_id,
          index: p.problem_index || p.index,
          rating: p.rating,
          url: p.url || `https://codeforces.com/problemset/problem/${p.contest_id}/${p.problem_index || p.index}`
        };
      }
    } catch (e) {
      console.error('[RankedMatchmaker] DB problem fetch failed:', e.message);
    }

    // Fallback: use Codeforces API style known problem
    const fallbackProblems = [
      { id: 'cf_1', name: 'Watermelon', contestId: 4, index: 'A', rating: 800, url: 'https://codeforces.com/problemset/problem/4/A' },
      { id: 'cf_2', name: 'Way Too Long Words', contestId: 71, index: 'A', rating: 800, url: 'https://codeforces.com/problemset/problem/71/A' },
      { id: 'cf_3', name: 'Theatre Square', contestId: 1, index: 'A', rating: 1000, url: 'https://codeforces.com/problemset/problem/1/A' },
      { id: 'cf_4', name: 'Next Round', contestId: 158, index: 'A', rating: 900, url: 'https://codeforces.com/problemset/problem/158/A' },
      { id: 'cf_5', name: 'Bit++', contestId: 282, index: 'A', rating: 1000, url: 'https://codeforces.com/problemset/problem/282/A' },
    ];
    return fallbackProblems[Math.floor(Math.random() * fallbackProblems.length)];
  }

  /**
   * Generate a unique room code
   */
  generateRoomCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = 'RD-';
    for (let i = 0; i < 8; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    return code;
  }

  /**
   * Create a ranked duel in DB and notify both players
   */
  async createRankedDuel(p1, p2) {
    const avgRating = Math.round((p1.rating + p2.rating) / 2);
    const problem = await this.pickProblem(avgRating);
    const roomCode = this.generateRoomCode();

    const [result] = await pool.query(
      `INSERT INTO ranked_duels 
       (player1_id, player2_id, problem, room_code, status, p1_rating_before, p2_rating_before, start_time)
       VALUES (?, ?, ?, ?, 'in_progress', ?, ?, NOW())`,
      [p1.userId, p2.userId, JSON.stringify(problem), roomCode, p1.rating, p2.rating]
    );

    const duelId = result.insertId;
    console.log(`[RankedMatchmaker] Created ranked duel #${duelId} between ${p1.displayName} vs ${p2.displayName}`);

    const matchData = {
      duelId,
      roomCode,
      problem,
      durationMinutes: 30,
      startTime: new Date().toISOString()
    };

    // Notify player 1
    if (p1.socket && p1.socket.connected) {
      p1.socket.emit('ranked_match_found', {
        ...matchData,
        opponent: {
          id: p2.userId,
          username: p2.username,
          displayName: p2.displayName,
          cfHandle: p2.cfHandle,
          rating: p2.rating,
          rankedPoints: p2.rankedPoints,
          avatarUrl: p2.avatarUrl || null
        },
        isPlayer1: true
      });
    }

    // Notify player 2
    if (p2.socket && p2.socket.connected) {
      p2.socket.emit('ranked_match_found', {
        ...matchData,
        opponent: {
          id: p1.userId,
          username: p1.username,
          displayName: p1.displayName,
          cfHandle: p1.cfHandle,
          rating: p1.rating,
          rankedPoints: p1.rankedPoints,
          avatarUrl: p1.avatarUrl || null
        },
        isPlayer1: false
      });
    }

    return { duelId, roomCode, problem, p1, p2 };
  }

  /**
   * Conclude a ranked duel: update DB, award ranked points
   * Winner: +25 points, Loser: -15 points (min 0)
   */
  async concludeRankedDuel(duelId, winnerId, loserId, extraOutcome = {}) {
    const WINNER_POINTS = 25;
    const LOSER_POINTS = -15;

    try {
      const [duels] = await pool.query(
        `SELECT rd.*, 
                u1.username AS p1_username, u1.display_name AS p1_display, u1.cf_handle AS p1_cf,
                u1.ranked_points AS p1_ranked_pts, u1.ranked_wins AS p1_wins,
                u2.username AS p2_username, u2.display_name AS p2_display, u2.cf_handle AS p2_cf,
                u2.ranked_points AS p2_ranked_pts, u2.ranked_wins AS p2_wins
         FROM ranked_duels rd
         JOIN users u1 ON rd.player1_id = u1.id
         JOIN users u2 ON rd.player2_id = u2.id
         WHERE rd.id = ?`,
        [duelId]
      );

      if (duels.length === 0) return null;
      const duel = duels[0];

      if (duel.status !== 'in_progress') return null;

      const isP1Winner = winnerId === duel.player1_id;
      const p1Change = isP1Winner ? WINNER_POINTS : LOSER_POINTS;
      const p2Change = isP1Winner ? LOSER_POINTS : WINNER_POINTS;

      // Update ranked duel record
      await pool.query(
        `UPDATE ranked_duels 
         SET winner_id = ?, loser_id = ?, status = 'completed', end_time = NOW(),
             ranked_points_p1 = ?, ranked_points_p2 = ?
         WHERE id = ?`,
        [winnerId, loserId, p1Change, p2Change, duelId]
      );

      // Update player 1 ranked points and stats
      await pool.query(
        `UPDATE users 
         SET ranked_points = GREATEST(0, CAST(ranked_points AS SIGNED) + ?),
             ranked_wins = ranked_wins + ?,
             ranked_losses = ranked_losses + ?
         WHERE id = ?`,
        [p1Change, isP1Winner ? 1 : 0, isP1Winner ? 0 : 1, duel.player1_id]
      );

      // Update player 2 ranked points and stats
      await pool.query(
        `UPDATE users 
         SET ranked_points = GREATEST(0, CAST(ranked_points AS SIGNED) + ?),
             ranked_wins = ranked_wins + ?,
             ranked_losses = ranked_losses + ?
         WHERE id = ?`,
        [p2Change, isP1Winner ? 0 : 1, isP1Winner ? 1 : 0, duel.player2_id]
      );

      // Fetch updated ranked points
      const [updatedUsers] = await pool.query(
        'SELECT id, ranked_points FROM users WHERE id IN (?, ?)',
        [duel.player1_id, duel.player2_id]
      );

      const p1Updated = updatedUsers.find(u => u.id === duel.player1_id);
      const p2Updated = updatedUsers.find(u => u.id === duel.player2_id);

      const winnerName = isP1Winner ? (duel.p1_display || duel.p1_username) : (duel.p2_display || duel.p2_username);
      const loserName = isP1Winner ? (duel.p2_display || duel.p2_username) : (duel.p1_display || duel.p1_username);

      const outcome = {
        duelId,
        winnerId,
        loserId,
        winnerName,
        loserName,
        isP1Winner,
        p1PointsChange: p1Change,
        p2PointsChange: p2Change,
        winnerPointsChange: isP1Winner ? p1Change : p2Change,
        loserPointsChange: isP1Winner ? p2Change : p1Change,
        p1NewPoints: p1Updated?.ranked_points || 0,
        p2NewPoints: p2Updated?.ranked_points || 0
      };

      // Emit to both players in the ranked room
      const finalOutcome = { ...outcome, ...extraOutcome };
      if (this.io) {
        this.io.to(`ranked_room_${duelId}`).emit('ranked_duel_concluded', finalOutcome);
      }

      console.log(`[RankedMatchmaker] Ranked duel #${duelId} concluded. Winner: ${winnerName} (+${WINNER_POINTS} pts)`);
      return finalOutcome;
    } catch (err) {
      console.error('[RankedMatchmaker] concludeRankedDuel error:', err.message);
      return null;
    }
  }

  /**
   * Forfeit an active ranked duel
   */
  async forfeitRankedDuel(duelId, forfeitingUserId) {
    try {
      const [duels] = await pool.query(
        'SELECT * FROM ranked_duels WHERE id = ? AND status = "in_progress"',
        [duelId]
      );
      if (duels.length === 0) return null;
      const duel = duels[0];

      const winnerId = duel.player1_id === forfeitingUserId ? duel.player2_id : duel.player1_id;
      const loserId = forfeitingUserId;

      return await this.concludeRankedDuel(duelId, winnerId, loserId);
    } catch (e) {
      console.error('[RankedMatchmaker] forfeitRankedDuel error:', e.message);
      return null;
    }
  }

  /**
   * Check all in-progress ranked duels for submission-based completion
   * This is called by submissionWatcher
   */
  async checkRankedDuels(submissionWatcherInstance) {
    try {
      const [duels] = await pool.query(
        `SELECT rd.*, 
                u1.cf_handle AS p1_cf, u1.display_name AS p1_display, u1.username AS p1_username,
                u2.cf_handle AS p2_cf, u2.display_name AS p2_display, u2.username AS p2_username
         FROM ranked_duels rd
         JOIN users u1 ON rd.player1_id = u1.id
         JOIN users u2 ON rd.player2_id = u2.id
         WHERE rd.status = 'in_progress'
           AND rd.start_time IS NOT NULL`
      );

      for (const duel of duels) {
        await this.checkRankedDuelSubmissions(duel, submissionWatcherInstance);
      }
    } catch (e) {
      console.error('[RankedMatchmaker] checkRankedDuels error:', e.message);
    }
  }

  async checkRankedDuelSubmissions(duel, submissionWatcherInstance) {
    try {
      let problem = null;
      try { problem = typeof duel.problem === 'string' ? JSON.parse(duel.problem) : duel.problem; } catch (e) { return; }
      if (!problem) return;

      const matchStartUnix = Math.floor(new Date(duel.start_time).getTime() / 1000);
      const durationSeconds = 30 * 60; // 30 minutes
      const isTimeExpired = (matchStartUnix + durationSeconds) <= Math.floor(Date.now() / 1000);

      // Check submissions for both players on the ranked problem
      const players = [
        { id: duel.player1_id, handle: duel.p1_cf, name: duel.p1_display || duel.p1_username, isP1: true },
        { id: duel.player2_id, handle: duel.p2_cf, name: duel.p2_display || duel.p2_username, isP1: false }
      ];

      const solvedByPlayer = {};

      for (const player of players) {
        if (!player.handle) continue;
        try {
          const axios = require('axios');
          const res = await axios.get(
            `https://codeforces.com/api/user.status?handle=${encodeURIComponent(player.handle)}&from=1&count=10`,
            { timeout: 5000 }
          );
          if (res.data?.status !== 'OK') continue;

          for (const sub of res.data.result) {
            if (sub.creationTimeSeconds < (matchStartUnix - 30)) continue;
            if (sub.verdict !== 'OK') continue;
            if (
              String(sub.problem.contestId) === String(problem.contestId) &&
              String(sub.problem.index).toUpperCase() === String(problem.index).toUpperCase()
            ) {
              solvedByPlayer[player.id] = { player, solvedAt: sub.creationTimeSeconds };
              break;
            }
          }
        } catch (e) { /* ignore individual fetch failures */ }
      }

      const p1Solved = solvedByPlayer[duel.player1_id];
      const p2Solved = solvedByPlayer[duel.player2_id];

      let winnerId = null;
      let loserId = null;

      if (p1Solved && !p2Solved) {
        winnerId = duel.player1_id;
        loserId = duel.player2_id;
      } else if (p2Solved && !p1Solved) {
        winnerId = duel.player2_id;
        loserId = duel.player1_id;
      } else if (p1Solved && p2Solved) {
        // Both solved → first to solve wins
        if (p1Solved.solvedAt <= p2Solved.solvedAt) {
          winnerId = duel.player1_id;
          loserId = duel.player2_id;
        } else {
          winnerId = duel.player2_id;
          loserId = duel.player1_id;
        }
      } else if (isTimeExpired) {
        // Time expired, no one solved → draw (no points change)
        await pool.query(
          `UPDATE ranked_duels SET status = 'completed', end_time = NOW() WHERE id = ?`,
          [duel.id]
        );
        if (this.io) {
          this.io.to(`ranked_room_${duel.id}`).emit('ranked_duel_concluded', {
            duelId: duel.id,
            isDraw: true,
            message: 'انتهى الوقت بالتعادل! لم يحل أي من المتنافسين المسألة.'
          });
        }
        return;
      }

      if (winnerId) {
        const verKey = `${duel.id}_${winnerId}`;
        if (!this.verifiedSolves.has(verKey)) {
          const winnerName = Number(winnerId) === Number(duel.player1_id)
            ? (duel.p1_display || duel.p1_username)
            : (duel.p2_display || duel.p2_username);
          const payload = {
            duelId: duel.id,
            userId: winnerId,
            userName: winnerName,
            loserId,
            problemName: problem.name || 'Ranked Problem'
          };
          this.pendingVerifications.set(verKey, payload);
          if (this.io) {
            this.io.to(`ranked_room_${duel.id}`).emit('ranked_fairplay_verification_required', payload);
          }
          console.log(`[Ranked FairPlay Gate] Duel #${duel.id} | Holding win for ${winnerName} pending SageMaker check`);
        } else {
          await this.concludeRankedDuel(duel.id, winnerId, loserId);
        }
      }
    } catch (err) {
      console.error(`[RankedMatchmaker] checkRankedDuelSubmissions #${duel.id} error:`, err.message);
    }
  }

  async verifyRankedFairPlay(duelId, userId, code) {
    const [duels] = await pool.query('SELECT * FROM ranked_duels WHERE id = ?', [duelId]);
    if (duels.length === 0) throw new Error('المبارزة المصنفة غير موجودة.');
    const duel = duels[0];
    const isP1 = Number(duel.player1_id) === Number(userId);
    const opponentId = isP1 ? duel.player2_id : duel.player1_id;

    const analysis = await fairPlayService.analyzeCode(code);
    const verKey = `${duelId}_${userId}`;
    this.pendingVerifications.delete(verKey);

    let outcome = null;
    if (analysis.verdict === 'AI_GENERATED' && analysis.ai_probability >= 0.55) {
      const aiPct = Math.round(analysis.ai_probability * 100);
      outcome = await this.concludeRankedDuel(duelId, opponentId, userId, {
        isAiCheat: true,
        cheaterId: userId,
        aiProbability: analysis.ai_probability,
        aiProbabilityPct: aiPct,
        message: `🛡️ تم إنهاء المبارزة المصنفة! كشف نظام AI Fair-Play كوداً مولّداً بالذكاء الاصطناعي (${aiPct}%) وتم احتساب الفوز للمنافس!`
      });
    } else {
      this.verifiedSolves.add(verKey);
      outcome = await this.concludeRankedDuel(duelId, userId, opponentId);
    }
    return { analysis, outcome, disqualified: Boolean(outcome?.isAiCheat) };
  }
}

module.exports = new RankedMatchmaker();

