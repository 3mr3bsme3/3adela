const pool = require('../config/db');
const bracketService = require('../services/bracketService');

/**
 * Challonge-style Tournament Controller
 */
class TournamentController {
  /**
   * List all tournaments with participant counts
   */
  async listTournaments(req, res) {
    try {
      const [tournaments] = await pool.query(
        `SELECT t.*, 
                u.username AS organizer_name,
                COUNT(tp.id) AS participants_count
         FROM tournaments t
         JOIN users u ON t.organizer_id = u.id
         LEFT JOIN tournament_participants tp ON t.id = tp.tournament_id
         GROUP BY t.id
         ORDER BY t.start_time DESC`
      );

      return res.json(tournaments);
    } catch (error) {
      console.error('[Tournaments List Error]', error);
      return res.status(500).json({ message: 'Error listing tournaments', error: error.message });
    }
  }

  /**
   * Get Challonge-style Bracket Tree for a tournament
   */
  async getTournamentBracket(req, res) {
    try {
      const { id } = req.params;

      // Tournament details
      const [tourneys] = await pool.query('SELECT * FROM tournaments WHERE id = ?', [id]);
      if (tourneys.length === 0) return res.status(404).json({ message: 'Tournament not found.' });
      const tournament = tourneys[0];

      // Rounds
      const [rounds] = await pool.query(
        'SELECT * FROM tournament_rounds WHERE tournament_id = ? ORDER BY round_number ASC',
        [id]
      );

      // Matches with user details
      const [matches] = await pool.query(
        `SELECT tm.*,
                u1.username AS player1_name, u1.cf_handle AS p1_cf, u1.duel_rating AS p1_rating, u1.avatar_url AS p1_avatar,
                u2.username AS player2_name, u2.cf_handle AS p2_cf, u2.duel_rating AS p2_rating, u2.avatar_url AS p2_avatar,
                w.username AS winner_name
         FROM tournament_matches tm
         LEFT JOIN users u1 ON tm.player1_id = u1.id
         LEFT JOIN users u2 ON tm.player2_id = u2.id
         LEFT JOIN users w ON tm.winner_id = w.id
         WHERE tm.tournament_id = ?
         ORDER BY tm.round_id ASC, tm.slot_number ASC`,
        [id]
      );

      // Group matches by round for clean Challonge bracket rendering
      const bracketTree = rounds.map(r => ({
        round_id: r.id,
        round_number: r.round_number,
        round_name: r.round_name,
        bracket_side: r.bracket_side,
        matches: matches.filter(m => m.round_id === r.id)
      }));

      // Participants
      const [participants] = await pool.query(
        `SELECT tp.*, u.username, u.cf_handle, u.duel_rating, u.avatar_url
         FROM tournament_participants tp
         JOIN users u ON tp.user_id = u.id
         WHERE tp.tournament_id = ?
         ORDER BY tp.seed ASC`,
        [id]
      );

      return res.json({
        tournament,
        rounds,
        bracketTree,
        participants
      });
    } catch (error) {
      console.error('[Bracket Fetch Error]', error);
      return res.status(500).json({ message: 'Error fetching bracket', error: error.message });
    }
  }

  /**
   * Create a new tournament
   */
  async createTournament(req, res) {
    try {
      const organizerId = req.user.id;
      const { name, description, format = 'single_elimination', field_size = 8, start_time, stream_url } = req.body;

      const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + Date.now();

      const [resInsert] = await pool.query(
        `INSERT INTO tournaments (
           slug, name, description, organizer_id, format, field_size, status, start_time, stream_url
         ) VALUES (?, ?, ?, ?, ?, ?, 'draft', ?, ?)`,
        [slug, name, description || '', organizerId, format, field_size, start_time || null, stream_url || null]
      );

      return res.status(201).json({
        message: 'Tournament created.',
        tournamentId: resInsert.insertId,
        slug
      });
    } catch (error) {
      console.error('[Tournament Create Error]', error);
      return res.status(500).json({ message: 'Error creating tournament', error: error.message });
    }
  }

  /**
   * Advance winner in tournament match
   */
  async advanceMatchWinner(req, res) {
    try {
      const { matchId } = req.params;
      const { winnerId } = req.body;

      await bracketService.advanceWinner(matchId, winnerId);
      return res.json({ success: true, message: 'Winner advanced to next bracket match!' });
    } catch (error) {
      console.error('[Advance Match Error]', error);
      return res.status(500).json({ message: 'Error advancing match', error: error.message });
    }
  }
}

module.exports = new TournamentController();

