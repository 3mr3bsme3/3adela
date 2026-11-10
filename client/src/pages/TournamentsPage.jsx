import React, { useState, useEffect } from 'react';
import { Trophy, Tv, CheckCircle2, Clock, Swords } from 'lucide-react';
import api from '../services/api';

export default function TournamentsPage() {
  const [bracketData, setBracketData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Fetch Challonge bracket for tournament #1
    api.get('/tournaments/1/bracket')
      .then(res => {
        setBracketData(res.data);
        setLoading(false);
      })
      .catch(() => {
        // Fallback default sample bracket for instant preview
        setBracketData({
          tournament: {
            name: '3adela Cairo Masters 2026',
            format: 'single_elimination',
            field_size: 8,
            stream_url: 'https://twitch.tv'
          },
          bracketTree: [
            {
              round_name: 'Quarter-Finals',
              matches: [
                { id: 1, slot_number: 1, player1_name: 'Alex (tourist)', player2_name: 'Amr Admin', score1: 1, score2: 0, status: 'completed', winner_name: 'Alex' },
                { id: 2, slot_number: 2, player1_name: 'Ziad (Petr)', player2_name: 'Omar (Benq)', score1: 0, score2: 0, status: 'live' },
                { id: 3, slot_number: 3, player1_name: 'Nour (Errichto)', player2_name: 'Tariq Challenger', score1: 0, score2: 0, status: 'ready' },
                { id: 4, slot_number: 4, player1_name: 'Kareem (Um_nik)', player2_name: 'Youssef DP', score1: 0, score2: 0, status: 'ready' },
              ]
            },
            {
              round_name: 'Semi-Finals',
              matches: [
                { id: 5, slot_number: 1, player1_name: 'Alex The Legend', player2_name: 'Winner of M2', score1: 0, score2: 0, status: 'pending' },
                { id: 6, slot_number: 2, player1_name: 'Winner of M3', player2_name: 'Winner of M4', score1: 0, score2: 0, status: 'pending' },
              ]
            },
            {
              round_name: 'Grand Final',
              matches: [
                { id: 7, slot_number: 1, player1_name: 'Finalist 1', player2_name: 'Finalist 2', score1: 0, score2: 0, status: 'pending' }
              ]
            }
          ]
        });
        setLoading(false);
      });
  }, []);

  return (
    <div className="space-y-6">
      {/* Tournament Top Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-purple-900/40 pb-4">
        <div>
          <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded text-xs bg-pink-500/20 text-pink-300 font-bold mb-1 border border-pink-500/30">
            Challonge Module • Single Elimination
          </div>
          <h2 className="text-2xl md:text-3xl font-bold font-gaming text-white">
            {bracketData?.tournament?.name || '3adela Cairo Masters 2026'}
          </h2>
          <p className="text-xs text-slate-400">
            8 متسابقين • إقصاء مباشر • تحكيم كودفورس الرسمي • تحديث لحظي للنتائج
          </p>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-xs text-emerald-400 flex items-center gap-1 font-bold">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping"></span> بث مباشر شغال
          </span>
          <a
            href={bracketData?.tournament?.stream_url || 'https://twitch.tv'}
            target="_blank"
            rel="noreferrer"
            className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs flex items-center gap-2 shadow-lg shadow-purple-600/30 transition-all"
          >
            <Tv className="w-4 h-4" />
            <span>مشاهدة البث</span>
          </a>
        </div>
      </div>

      {/* Challonge Bracket View Tree */}
      <div className="overflow-x-auto py-6 px-2">
        <div className="min-w-[800px] grid grid-cols-3 gap-8 items-center" dir="ltr">
          {bracketData?.bracketTree?.map((round, rIdx) => (
            <div key={rIdx} className="space-y-6">
              <div className="text-center font-gaming text-xs font-bold text-cyan-400 uppercase tracking-widest border-b border-cyan-400/20 pb-2">
                {round.round_name}
              </div>

              <div className={`space-y-${rIdx === 0 ? '4' : rIdx === 1 ? '16' : '24'}`}>
                {round.matches?.map((match) => {
                  const isLive = match.status === 'live';
                  const isCompleted = match.status === 'completed';

                  return (
                    <div
                      key={match.id}
                      className={`cyber-card rounded-xl p-3 relative ${
                        isLive
                          ? 'border-pink-500 shadow-lg shadow-pink-500/25'
                          : isCompleted
                          ? 'border-emerald-500/40'
                          : ''
                      }`}
                    >
                      <div className="flex justify-between items-center text-[10px] text-slate-400 mb-1.5">
                        <span>Match #{match.slot_number}</span>
                        {isCompleted && (
                          <span className="text-emerald-400 font-bold flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" /> تم الفوز
                          </span>
                        )}
                        {isLive && (
                          <span className="text-pink-400 font-bold animate-pulse flex items-center gap-1">
                            <Swords className="w-3 h-3" /> LIVE NOW
                          </span>
                        )}
                        {match.status === 'ready' && (
                          <span className="text-amber-400 font-bold flex items-center gap-1">
                            <Clock className="w-3 h-3" /> Ready
                          </span>
                        )}
                        {match.status === 'pending' && <span className="text-slate-500">Scheduled</span>}
                      </div>

                      {/* Player 1 */}
                      <div className="flex justify-between items-center py-1.5 font-bold text-xs text-white border-b border-slate-800">
                        <span className="flex items-center gap-1.5 truncate">
                          {match.player1_name || 'TBD Player 1'}
                        </span>
                        <span className="text-cyan-400 font-mono ml-2">
                          {isCompleted ? (match.score1 > match.score2 ? '1 (AC)' : '0') : '-'}
                        </span>
                      </div>

                      {/* Player 2 */}
                      <div className="flex justify-between items-center py-1.5 text-xs text-slate-300">
                        <span className="flex items-center gap-1.5 truncate">
                          {match.player2_name || 'TBD Player 2'}
                        </span>
                        <span className="text-slate-500 font-mono ml-2">
                          {isCompleted ? (match.score2 > match.score1 ? '1 (AC)' : '0') : '-'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
