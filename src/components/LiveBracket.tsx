import * as React from 'react';
import { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import { Trophy, Users, Clock, RefreshCw, AlertCircle } from 'lucide-react';
import * as challongeService from '../services/challongeService';
import { Tournament, Match, Participant } from '../types';
import { motion, AnimatePresence } from 'motion/react';

export const LiveBracket: React.FC = () => {
  const { tournamentId } = useParams<{ tournamentId: string }>();
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchTournament = async () => {
    if (!tournamentId) return;
    try {
      const data = await challongeService.syncTournament(tournamentId);
      setTournament(data);
      setError(null);
    } catch (err: any) {
      console.error('Failed to fetch live bracket:', err);
      setError('Failed to load live bracket. Please check the tournament ID.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchTournament();
    const interval = setInterval(fetchTournament, 30000); // Refresh every 30s
    return () => clearInterval(interval);
  }, [tournamentId]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#000000] flex items-center justify-center">
        <div className="text-center">
          <RefreshCw className="w-12 h-12 text-[#7c3aed] animate-spin mx-auto mb-4" />
          <p className="text-[#e9d5ff] font-black uppercase tracking-widest text-xs">Loading Live Stage...</p>
        </div>
      </div>
    );
  }

  if (error || !tournament) {
    return (
      <div className="min-h-screen bg-[#000000] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[#0a0a0a] border border-[#1a1a1a] rounded-3xl p-8 text-center">
          <AlertCircle className="w-16 h-16 text-red-500 mx-auto mb-4" />
          <h2 className="text-xl font-black text-white uppercase mb-2">Error</h2>
          <p className="text-muted-foreground text-sm mb-6">{error || 'Tournament not found'}</p>
          <button 
            onClick={() => window.location.reload()}
            className="bg-[#7c3aed] text-white px-8 py-3 rounded-xl font-black text-xs uppercase tracking-widest"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  const getPlayerName = (id: number | null) => {
    if (!id) return 'TBD';
    const p = tournament.participants.find(p => p.id === id);
    return p ? p.name : `Player ${id}`;
  };

  // Group matches by round
  const rounds: { [key: number]: Match[] } = {};
  tournament.matches.forEach(match => {
    if (!rounds[match.round]) rounds[match.round] = [];
    rounds[match.round].push(match);
  });

  const sortedRounds = Object.keys(rounds).map(Number).sort((a, b) => a - b);

  return (
    <div className="min-h-screen bg-[#000000] text-white font-sans p-4 md:p-8">
      {/* Header */}
      <div className="max-w-7xl mx-auto mb-12 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div>
          <div className="flex items-center gap-3 mb-2">
            <Trophy className="text-[#7c3aed]" size={32} />
            <h1 className="text-3xl md:text-5xl font-black uppercase tracking-tighter italic">
              {tournament.name} <span className="text-[#7c3aed]">LIVE</span>
            </h1>
          </div>
          <p className="text-[#e9d5ff] font-bold uppercase tracking-[0.3em] text-[10px] ml-1">
            Clash Engine Stage View • {tournament.participants.length} Participants
          </p>
        </div>
        
        <div className="flex items-center gap-4 bg-[#0a0a0a] border border-[#1a1a1a] p-4 rounded-2xl">
          <div className="flex -space-x-2">
            {tournament.participants.slice(0, 5).map((p, i) => (
              <div key={p.id} className="w-8 h-8 rounded-full bg-[#1e1b4b] border-2 border-[#000000] flex items-center justify-center text-[10px] font-black text-[#e9d5ff]">
                {p.name.charAt(0)}
              </div>
            ))}
            {tournament.participants.length > 5 && (
              <div className="w-8 h-8 rounded-full bg-[#7c3aed] border-2 border-[#000000] flex items-center justify-center text-[10px] font-black text-white">
                +{tournament.participants.length - 5}
              </div>
            )}
          </div>
          <div className="h-8 w-px bg-[#1a1a1a]" />
          <div className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-[#e9d5ff]">
            <RefreshCw size={14} className="animate-spin" />
            Live Sync
          </div>
        </div>
      </div>

      {/* Bracket View */}
      <div className="max-w-7xl mx-auto overflow-x-auto pb-12 scrollbar-hide">
        <div className="flex gap-12 min-w-max px-4">
          {sortedRounds.map((roundNum) => (
            <div key={roundNum} className="flex flex-col gap-8 w-64 md:w-80">
              <div className="text-center mb-4">
                <h3 className="text-[10px] font-black text-[#7c3aed] uppercase tracking-[0.4em] mb-1">Round</h3>
                <div className="text-2xl font-black italic uppercase tracking-tighter text-white">
                  {roundNum > 0 ? `Winners ${roundNum}` : `Losers ${Math.abs(roundNum)}`}
                </div>
              </div>
              
              <div className="flex flex-col justify-around flex-grow gap-6">
                {rounds[roundNum].sort((a, b) => a.suggested_play_order - b.suggested_play_order).map((match) => (
                  <motion.div 
                    key={match.id}
                    initial={{ opacity: 0, x: -20 }}
                    animate={{ opacity: 1, x: 0 }}
                    className="relative group"
                  >
                    <div className={cn(
                      "bg-[#0a0a0a] border border-[#1a1a1a] rounded-xl overflow-hidden transition-all duration-300",
                      match.state === 'open' ? "ring-1 ring-[#7c3aed]/30 shadow-[0_0_20px_rgba(124,58,237,0.1)]" : "opacity-80"
                    )}>
                      {/* Match Header */}
                      <div className="bg-[#1a1a1a]/50 px-3 py-1.5 flex items-center justify-between border-b border-[#1a1a1a]">
                        <span className="text-[8px] font-black text-muted-foreground uppercase tracking-widest">Match #{match.id}</span>
                        {match.state === 'open' && (
                          <span className="flex items-center gap-1 text-[8px] font-black text-[#7c3aed] uppercase tracking-widest animate-pulse">
                            <span className="w-1 h-1 bg-[#7c3aed] rounded-full" />
                            Live
                          </span>
                        )}
                      </div>

                      {/* Players */}
                      <div className="p-3 space-y-2">
                        <div className={cn(
                          "flex items-center justify-between p-2 rounded-lg transition-colors",
                          match.state === 'complete' && "bg-[#1e1b4b]/20"
                        )}>
                          <div className="flex items-center gap-3">
                            <div className="w-6 h-6 rounded bg-[#1e1b4b] flex items-center justify-center text-[10px] font-black text-[#e9d5ff]">1</div>
                            <span className={cn(
                              "text-xs font-black uppercase tracking-tight",
                              match.state === 'complete' ? "text-white" : "text-white"
                            )}>
                              {getPlayerName(match.player1_id)}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center justify-center h-px bg-[#1a1a1a] relative">
                          <span className="absolute bg-[#0a0a0a] px-2 text-[8px] font-black text-muted-foreground italic">VS</span>
                        </div>

                        <div className={cn(
                          "flex items-center justify-between p-2 rounded-lg transition-colors",
                          match.state === 'complete' && "bg-[#1e1b4b]/20"
                        )}>
                          <div className="flex items-center gap-3">
                            <div className="w-6 h-6 rounded bg-[#1e1b4b] flex items-center justify-center text-[10px] font-black text-[#e9d5ff]">2</div>
                            <span className={cn(
                              "text-xs font-black uppercase tracking-tight",
                              match.state === 'complete' ? "text-white" : "text-white"
                            )}>
                              {getPlayerName(match.player2_id)}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </motion.div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Footer */}
      <div className="max-w-7xl mx-auto mt-12 pt-8 border-t border-[#1a1a1a] flex flex-col md:flex-row items-center justify-between gap-6 text-muted-foreground">
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
          <span className="text-[10px] font-black uppercase tracking-widest">System Operational</span>
        </div>
        <p className="text-[10px] font-black uppercase tracking-widest italic">
          Powered by <span className="text-[#7c3aed]">Clash Engine</span> • Gear Sports NZ
        </p>
      </div>
    </div>
  );
};

function cn(...inputs: any[]) {
  return inputs.filter(Boolean).join(' ');
}
