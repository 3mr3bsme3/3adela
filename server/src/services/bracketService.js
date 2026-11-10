const pool = require('../config/db');

/**
 * Service to manage Challonge-style tournament brackets
 */
class BracketService {
  /**
   * Standard tournament seed pairings for power of 2
   */
  getSeedPairings(size) {
    if (size === 4) {
      return [[1, 4], [2, 3]];
    }
    if (size === 8) {
      return [
        [1, 8],
        [4, 5],
        [2, 7],
        [3, 6]
      ];
    }
    if (size === 16) {
      return [
        [1, 16], [8, 9],
        [4, 13], [5, 12],
        [2, 15], [7, 10],
        [3, 14], [6, 11]
      ];
    }
    // Default fallback simple paired
    const pairs = [];
    for (let i = 1; i <= size / 2; i++) {
      pairs.push([i, size - i + 1]);
    }
    return pairs;
  }

  /**
   * Generate rounds and matches for single elimination tournament
   */
  async generateSingleElimination(tournamentId, fieldSize = 8) {
    const numRounds = Math.log2(fieldSize);
    const roundNames = [];
    
    for (let r = 1; r <= numRounds; r++) {
      const remaining = Math.pow(2, numRounds - r + 1);
      if (remaining === 2) roundNames.push('Grand Final');
      else if (remaining === 4) roundNames.push('Semi-Finals');
      else if (remaining === 8) roundNames.push('Quarter-Finals');
      else roundNames.push(`Round of ${remaining}`);
    }

    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();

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

      // 3. Create Matches round by round (bottom-up or top-down)
      const pairings = this.getSeedPairings(fieldSize);
      const matchMap = {}; // key: `roundIndex_slotIndex` -> matchId

      // Round 1 (Quarter-Finals for 8 players)
      for (let s = 0; s < pairings.length; s++) {
        const [s1, s2] = pairings[s];
        const p1 = seedToUser[s1] || null;
        const p2 = seedToUser[s2] || null;

        const [mRes] = await connection.query(
          `INSERT INTO tournament_matches (tournament_id, round_id, slot_number, player1_id, player2_id, status)
           VALUES (?, ?, ?, ?, ?, 'ready')`,
          [tournamentId, roundIds[0], s + 1, p1, p2]
        );
        matchMap[`0_${s}`] = mRes.insertId;
      }

      // Subsequent rounds (Empty slots waiting for winners)
      for (let r = 1; r < numRounds; r++) {
        const numMatches = Math.pow(2, numRounds - r - 1);
        for (let s = 0; s < numMatches; s++) {
          const [mRes] = await connection.query(
            `INSERT INTO tournament_matches (tournament_id, round_id, slot_number, status)
             VALUES (?, ?, ?, 'pending')`,
            [tournamentId, roundIds[r], s + 1]
          );
          matchMap[`${r}_${s}`] = mRes.insertId;

          // Connect previous round matches to this next_match_id
          const prevSlot1 = s * 2;
          const prevSlot2 = s * 2 + 1;
          const prevMatch1Id = matchMap[`${r - 1}_${prevSlot1}`];
          const prevMatch2Id = matchMap[`${r - 1}_${prevSlot2}`];

          if (prevMatch1Id) {
            await connection.query(`UPDATE tournament_matches SET next_match_id = ? WHERE id = ?`, [mRes.insertId, prevMatch1Id]);
          }
          if (prevMatch2Id) {
            await connection.query(`UPDATE tournament_matches SET next_match_id = ? WHERE id = ?`, [mRes.insertId, prevMatch2Id]);
          }
        }
      }

      // Update tournament status
      await connection.query(`UPDATE tournaments SET status = 'in_progress' WHERE id = ?`, [tournamentId]);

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
   * Advance winner of a tournament match to the next match in bracket
   */
  async advanceWinner(matchId, winnerId) {
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();

      // Fetch match
      const [matches] = await connection.query(
        `SELECT id, tournament_id, next_match_id, player1_id, player2_id, slot_number 
         FROM tournament_matches WHERE id = ?`,
        [matchId]
      );
      if (matches.length === 0) throw new Error('Match not found');
      const match = matches[0];

      // Mark match completed
      await connection.query(
        `UPDATE tournament_matches SET winner_id = ?, status = 'completed' WHERE id = ?`,
        [winnerId, matchId]
      );

      // Advance into next_match_id if exists
      if (match.next_match_id) {
        const [nextMatches] = await connection.query(
          `SELECT id, player1_id, player2_id FROM tournament_matches WHERE id = ?`,
          [match.next_match_id]
        );
        if (nextMatches.length > 0) {
          const nextMatch = nextMatches[0];
          let updateSql = '';
          if (!nextMatch.player1_id) {
            updateSql = `UPDATE tournament_matches SET player1_id = ? WHERE id = ?`;
          } else {
            updateSql = `UPDATE tournament_matches SET player2_id = ?, status = 'ready' WHERE id = ?`;
          }
          await connection.query(updateSql, [winnerId, match.next_match_id]);
        }
      } else {
        // This was the Grand Final! Tournament completed
        await connection.query(
          `UPDATE tournaments SET status = 'completed' WHERE id = ?`,
          [match.tournament_id]
        );
        await connection.query(
          `UPDATE tournament_participants SET status = 'champion', final_place = 1 
           WHERE tournament_id = ? AND user_id = ?`,
          [match.tournament_id, winnerId]
        );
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

