/**
 * Elo Rating Calculation Service for 3adela CP Duels
 */
class EloService {
  /**
   * Determine K-Factor based on player rating and experience
   */
  getKFactor(rating) {
    if (rating < 1400) return 32;
    if (rating < 2000) return 24;
    return 16;
  }

  /**
   * Calculate new ratings after a match
   * @param {number} ratingA - Rating of Player A
   * @param {number} ratingB - Rating of Player B
   * @param {number} actualScoreA - 1 for A win, 0.5 for draw, 0 for B win
   * @returns {{ deltaA: number, deltaB: number, newRatingA: number, newRatingB: number }}
   */
  calculateEloChange(ratingA, ratingB, actualScoreA) {
    const actualScoreB = 1 - actualScoreA;
    
    // Expected scores
    const expectedScoreA = 1 / (1 + Math.pow(10, (ratingB - ratingA) / 400));
    const expectedScoreB = 1 / (1 + Math.pow(10, (ratingA - ratingB) / 400));

    const kA = this.getKFactor(ratingA);
    const kB = this.getKFactor(ratingB);

    const deltaA = Math.round(kA * (actualScoreA - expectedScoreA));
    const deltaB = Math.round(kB * (actualScoreB - expectedScoreB));

    return {
      deltaA,
      deltaB,
      newRatingA: Math.max(100, ratingA + deltaA),
      newRatingB: Math.max(100, ratingB + deltaB)
    };
  }

  /**
   * Calculate XP and Coins earned after a duel
   */
  calculateRewards(won, isRanked, problemRating) {
    let xp = 30; // participation
    let coins = 10;

    if (won) {
      xp += 70;
      coins += 25;
      if (problemRating >= 1600) {
        xp += Math.round((problemRating - 1600) / 10);
        coins += 15;
      }
    }

    if (!isRanked) {
      xp = Math.round(xp * 0.5);
      coins = Math.round(coins * 0.5);
    }

    return { xp, coins };
  }
}

module.exports = new EloService();

