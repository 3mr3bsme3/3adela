const axios = require('axios');

const CF_API_BASE = process.env.CF_API_BASE || 'https://codeforces.com/api';

/**
 * Service to interact with the public Codeforces API
 */
class CodeforcesService {
  /**
   * Fetch Codeforces user information (rating, rank, titlePhoto)
   */
  async getUserInfo(handle) {
    try {
      const response = await axios.get(`${CF_API_BASE}/user.info?handles=${encodeURIComponent(handle)}`, { timeout: 8000 });
      if (response.data.status === 'OK' && response.data.result.length > 0) {
        return response.data.result[0];
      }
      return null;
    } catch (error) {
      console.error(`[Codeforces API] Error fetching user ${handle}:`, error.message);
      return null;
    }
  }

  /**
   * Verify handle ownership via deliberate Compilation Error (CE) submission
   */
  async verifyHandleViaCompileError(handle, challengeContestId, challengeIndex, initiatedAtTimestamp) {
    try {
      const response = await axios.get(`${CF_API_BASE}/user.status?handle=${encodeURIComponent(handle)}&from=1&count=15`, { timeout: 8000 });
      if (response.data.status !== 'OK') return false;

      const submissions = response.data.result;
      const matchingSub = submissions.find(sub => {
        const matchesProblem = sub.problem.contestId === parseInt(challengeContestId, 10) && 
                               sub.problem.index.toUpperCase() === challengeIndex.toUpperCase();
        const matchesVerdict = sub.verdict === 'COMPILATION_ERROR';
        const submittedAfter = sub.creationTimeSeconds >= (initiatedAtTimestamp - 90);
        return matchesProblem && matchesVerdict && submittedAfter;
      });

      return Boolean(matchingSub);
    } catch (error) {
      console.error(`[Codeforces API] Error verifying handle ${handle}:`, error.message);
      return false;
    }
  }

  /**
   * Fetch multiple random problems according to filters
   */
  async getRandomProblems(count = 1, minRating = 1000, maxRating = 1600, tags = []) {
    try {
      let url = `${CF_API_BASE}/problemset.problems`;
      if (tags && tags.length > 0) {
        url += `?tags=${encodeURIComponent(tags.join(';'))}`;
      }
      const response = await axios.get(url, { timeout: 10000 });
      if (response.data.status !== 'OK') return this.getFallbackProblems(count);

      let problems = response.data.result.problems.filter(p => {
        if (!p.rating) return false;
        return p.rating >= minRating && p.rating <= maxRating;
      });

      if (problems.length === 0) {
        problems = response.data.result.problems.filter(p => p.rating && p.rating >= 800);
      }

      // Shuffle and pick `count`
      const shuffled = problems.sort(() => 0.5 - Math.random());
      const selected = shuffled.slice(0, Math.min(count, shuffled.length)).map((p, idx) => ({
        id: `p_${idx + 1}`,
        contestId: p.contestId,
        index: p.index,
        name: p.name,
        rating: p.rating,
        tags: p.tags,
        url: `https://codeforces.com/problemset/problem/${p.contestId}/${p.index}`,
        solvedByP1: false,
        solvedByP2: false
      }));

      return selected.length > 0 ? selected : this.getFallbackProblems(count);
    } catch (error) {
      console.error('[Codeforces API] Error fetching problems:', error.message);
      return this.getFallbackProblems(count);
    }
  }

  getFallbackProblems(count = 1) {
    const list = [
      { id: 'p_1', contestId: 1899, index: 'A', name: 'Game with Integers', rating: 900, tags: ['games', 'math'], url: 'https://codeforces.com/problemset/problem/1899/A', solvedByP1: false, solvedByP2: false },
      { id: 'p_2', contestId: 1899, index: 'B', name: '250 Thousand Tons of TNT', rating: 1100, tags: ['brute force', 'number theory'], url: 'https://codeforces.com/problemset/problem/1899/B', solvedByP1: false, solvedByP2: false },
      { id: 'p_3', contestId: 1899, index: 'C', name: 'Yarik and Array', rating: 1400, tags: ['dp', 'greedy'], url: 'https://codeforces.com/problemset/problem/1899/C', solvedByP1: false, solvedByP2: false },
      { id: 'p_4', contestId: 1899, index: 'D', name: 'Alex\'s whims', rating: 1600, tags: ['constructive algorithms', 'trees'], url: 'https://codeforces.com/problemset/problem/1899/D', solvedByP1: false, solvedByP2: false }
    ];
    return list.slice(0, count);
  }

  /**
   * Check submissions for a player against list of problems
   */
  async checkPlayerSubmissions(handle, problemsList, matchStartTimeUnix) {
    try {
      const response = await axios.get(`${CF_API_BASE}/user.status?handle=${encodeURIComponent(handle)}&from=1&count=20`, { timeout: 8000 });
      if (response.data.status !== 'OK') return [];

      const submissions = response.data.result;
      const solvedIds = [];

      for (const p of problemsList) {
        const solved = submissions.some(sub => {
          const matchContest = sub.problem.contestId === p.contestId;
          const matchIndex = sub.problem.index.toUpperCase() === p.index.toUpperCase();
          const isOk = sub.verdict === 'OK';
          const isAfterStart = sub.creationTimeSeconds >= (matchStartTimeUnix - 30);
          return matchContest && matchIndex && isOk && isAfterStart;
        });
        if (solved) solvedIds.push(p.id);
      }

      return solvedIds;
    } catch (error) {
      console.error(`[Codeforces API] Error checking submissions for ${handle}:`, error.message);
      return [];
    }
  }
}

module.exports = new CodeforcesService();
