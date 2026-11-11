const pool = require('../config/db');

/**
 * BracketService
 * Manages Challonge-style single-elimination tournament brackets and Round-Robin leagues.
 */
class BracketService {
  /**
   * Universal standard tournament seed pairings for power of 2 (4, 8, 16, 32, 64)
   * Uses standard NCAA / Challonge seeding so top seeds meet in later rounds.
   */
  getSeedPairings(size) {
    let teams = [1, 2];
    while (teams.length < size) {
      const nextRound = [];
      const sum = teams.length * 2 + 1;
      for (let i = 0; i < teams.length; i++) {
        nextRound.push(teams[i]);
        nextRound.push(sum - teams[i]);
      }
      teams = nextRound;
    }
    const pairings = [];
    for (let i = 0; i < teams.length; i += 2) {
      pairings.push([teams[i], teams[i + 1]]);
    }
    return pairings;
  }

  /**
   * Generate rounds and matches for single elimination tournament (8, 16, 32, 64)
   */
  async generateSingleElimination(tournamentId, fieldSize = 8, problems = []) {
    const numRounds = Math.log2(fieldSize);
    const roundNames = [];

    for (let r = 1; r <= numRounds; r++) {
      const remaining = Math.pow(2, numRounds - r + 1);
      if (remaining === 2) roundNames.push('النهائي الكبير (Grand Final)');
      else if (remaining === 4) roundNames.push('نصف النهائي (Semi-Finals)');
      else if (remaining === 8) roundNames.push('ربع النهائي (Quarter-Finals)');
      else if (remaining === 16) roundNames.push('دور الـ 16 (Round of 16)');
      else if (remaining === 32) roundNames.push('دور الـ 32 (Round of 32)');
      else if (remaining === 64) roundNames.push('دور الـ 64 (Round of 64)');
      else roundNames.push(`دور الـ ${remaining}`);
    }

    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();

      // Clear any prior rounds/matches for this tournament
      await connection.query('DELETE FROM tournament_matches WHERE tournament_id = ?', [tournamentId]);
      await connection.query('DELETE FROM tournament_rounds WHERE tournament_id = ?', [tournamentId]);

      // 1. Create Rounds
      const roundIds = [];
      for (let i = 0; i < roundNames.length; i++) {
        const [res] = await connection.query(
          `INSERT INTO tournament_rounds (tournament_id, round_number, round_name, bracket_side)
           VALUES (?, ?, ?, 'winners')`,
          [tournamentId, i + 1, roundNames[i]]
        );
        roundIds.push(res.insertId);
      }

      // 2. Fetch seeded participants
      const [participants] = await connection.query(
        `SELECT user_id, seed FROM tournament_participants
         WHERE tournament_id = ?
         ORDER BY seed ASC`,
        [tournamentId]
      );

      const seedToUser = {};
      participants.forEach(p => {
        seedToUser[p.seed] = p.user_id;
      });

      // 3. Create Matches round by round
      const pairings = this.getSeedPairings(fieldSize);
      const matchMap = {}; // key: `roundIndex_slotIndex` -> matchId
      const problemsJson = problems && problems.length > 0 ? JSON.stringify(problems) : null;

      // Round 1 (Initial Matches with seeded players)
      for (let s = 0; s < pairings.length; s++) {
        const [s1, s2] = pairings[s];
        const p1 = seedToUser[s1] || null;
        const p2 = seedToUser[s2] || null;
        const status = p1 && p2 ? 'ready' : (p1 || p2 ? 'pending' : 'pending');

        const [mRes] = await connection.query(
          `INSERT INTO tournament_matches (tournament_id, round_id, slot_number, player1_id, player2_id, status, problems)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [tournamentId, roundIds[0], s + 1, p1, p2, status, problemsJson]
        );
        matchMap[`0_${s}`] = mRes.insertId;
      }

      // Subsequent rounds (Empty slots waiting for winners)
      for (let r = 1; r < numRounds; r++) {
        const numMatches = Math.pow(2, numRounds - r - 1);
        for (let s = 0; s < numMatches; s++) {
          const [mRes] = await connection.query(
            `INSERT INTO tournament_matches (tournament_id, round_id, slot_number, status, problems)
             VALUES (?, ?, ?, 'pending', ?)`,
            [tournamentId, roundIds[r], s + 1, problemsJson]
          );
          matchMap[`${r}_${s}`] = mRes.insertId;

          // Connect previous round matches to this next_match_id
          const prevSlot1 = s * 2;
          const prevSlot2 = s * 2 + 1;
          const prevMatch1Id = matchMap[`${r - 1}_${prevSlot1}`];
          const prevMatch2Id = matchMap[`${r - 1}_${prevSlot2}`];

          if (prevMatch1Id) {
            await connection.query('UPDATE tournament_matches SET next_match_id = ? WHERE id = ?', [mRes.insertId, prevMatch1Id]);
          }
          if (prevMatch2Id) {
            await connection.query('UPDATE tournament_matches SET next_match_id = ? WHERE id = ?', [mRes.insertId, prevMatch2Id]);
          }
        }
      }

      // Update tournament status to in_progress
      await connection.query(
        "UPDATE tournaments SET status = 'in_progress', start_time = NOW() WHERE id = ?",
        [tournamentId]
      );

      await connection.commit();
      return { success: true, roundIds };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  /**
   * Generate Round-Robin (الدوري) schedule where every player faces every other player
   */
  async generateRoundRobin(tournamentId, participants, problems = []) {
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();

      await connection.query('DELETE FROM tournament_matches WHERE tournament_id = ?', [tournamentId]);
      await connection.query('DELETE FROM tournament_rounds WHERE tournament_id = ?', [tournamentId]);

      const n = participants.length;
      const playerList = [...participants];
      // If odd number, add a null for BYE
      if (playerList.length % 2 !== 0) {
        playerList.push(null);
      }

      const totalRounds = playerList.length - 1;
      const half = playerList.length / 2;
      const problemsJson = problems && problems.length > 0 ? JSON.stringify(problems) : null;

      for (let roundIdx = 0; roundIdx < totalRounds; roundIdx++) {
        const roundName = `الجولة ${roundIdx + 1} (Matchday ${roundIdx + 1})`;
        const [rRes] = await connection.query(
          `INSERT INTO tournament_rounds (tournament_id, round_number, round_name, bracket_side)
           VALUES (?, ?, ?, 'group')`,
          [tournamentId, roundIdx + 1, roundName]
        );
        const roundId = rRes.insertId;

        for (let i = 0; i < half; i++) {
          const p1 = playerList[i];
          const p2 = playerList[playerList.length - 1 - i];

          if (p1 && p2) {
            await connection.query(
              `INSERT INTO tournament_matches (tournament_id, round_id, slot_number, player1_id, player2_id, status, problems)
               VALUES (?, ?, ?, ?, ?, 'ready', ?)`,
              [tournamentId, roundId, i + 1, p1.user_id, p2.user_id, problemsJson]
            );
          }
        }

        // Rotate elements for circle method (keep index 0 fixed)
        const last = playerList.pop();
        playerList.splice(1, 0, last);
      }

      await connection.query(
        "UPDATE tournaments SET status = 'in_progress', start_time = NOW() WHERE id = ?",
        [tournamentId]
      );

      await connection.commit();
      return { success: true };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  /**
   * Advance winner of a tournament match to the next match in bracket
   */
  async advanceWinner(matchId, winnerId, score1 = 1, score2 = 0) {
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();

      const [matches] = await connection.query(
        `SELECT id, tournament_id, next_match_id, player1_id, player2_id, slot_number 
         FROM tournament_matches WHERE id = ?`,
        [matchId]
      );
      if (matches.length === 0) throw new Error('المباراة غير موجودة.');
      const match = matches[0];

      // Mark match completed
      await connection.query(
        `UPDATE tournament_matches 
         SET winner_id = ?, score1 = ?, score2 = ?, status = 'completed' 
         WHERE id = ?`,
        [winnerId, score1, score2, matchId]
      );

      // Check if tournament is round_robin or single_elimination
      const [[tournament]] = await connection.query(
        'SELECT format FROM tournaments WHERE id = ?',
        [match.tournament_id]
      );

      if (tournament.format === 'round_robin' || tournament.format === 'league') {
        // Award points to winner
        await connection.query(
          'UPDATE tournament_participants SET tournament_points = tournament_points + 3 WHERE tournament_id = ? AND user_id = ?',
          [match.tournament_id, winnerId]
        );

        // Check if all matches completed
        const [[remaining]] = await connection.query(
          "SELECT COUNT(*) as count FROM tournament_matches WHERE tournament_id = ? AND status != 'completed'",
          [match.tournament_id]
        );

        if (Number(remaining.count) === 0) {
          // Conclude League: Rank by points
          const [rankings] = await connection.query(
            `SELECT user_id, tournament_points FROM tournament_participants 
             WHERE tournament_id = ? ORDER BY tournament_points DESC, id ASC`,
            [match.tournament_id]
          );

          if (rankings.length > 0) {
            await connection.query(
              "UPDATE tournaments SET status = 'completed' WHERE id = ?",
              [match.tournament_id]
            );
            await connection.query(
              "UPDATE tournament_participants SET status = 'champion', final_place = 1 WHERE tournament_id = ? AND user_id = ?",
              [match.tournament_id, rankings[0].user_id]
            );
          }
        }
      } else {
        // Single Elimination: Advance into next_match_id
        if (match.next_match_id) {
          const [nextMatches] = await connection.query(
            'SELECT id, player1_id, player2_id FROM tournament_matches WHERE id = ?',
            [match.next_match_id]
          );
          if (nextMatches.length > 0) {
            const nextMatch = nextMatches[0];
            let updateSql = '';
            if (!nextMatch.player1_id) {
              updateSql = 'UPDATE tournament_matches SET player1_id = ? WHERE id = ?';
            } else {
              updateSql = "UPDATE tournament_matches SET player2_id = ?, status = 'ready' WHERE id = ?";
            }
            await connection.query(updateSql, [winnerId, match.next_match_id]);
          }
        } else {
          // This was the Grand Final! Tournament completed
          await connection.query(
            "UPDATE tournaments SET status = 'completed' WHERE id = ?",
            [match.tournament_id]
          );
          await connection.query(
            "UPDATE tournament_participants SET status = 'champion', final_place = 1 WHERE tournament_id = ? AND user_id = ?",
            [match.tournament_id, winnerId]
          );
        }
      }

      await connection.commit();
      return { success: true };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }
}

module.exports = new BracketService();
