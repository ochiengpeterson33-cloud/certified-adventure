import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Vote,
  Trophy,
  CheckCircle2,
  Clock,
  Lock,
  Radio,
  BarChart3,
  Compass,
  Users,
  Check,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '../lib/supabase';
import {
  useCulturePolls,
  useCulturePollVotes,
  useMyRemotePollVotes,
  castCulturePollVote,
  getSavedUserPollVotes,
  getOrCreateVoterToken,
  resolvePollStatus,
  mergePollTallyRows,
  LOCAL_POLL_SYNC_EVENT,
  CulturePoll,
  TallyMap,
  ResolvedPollStatus,
  usePollsTheme,
  parseExperiencesGlassConfig,
  computeExperiencesGlassStyles,
} from '../hooks/useSupabaseData';
import { useTheme } from '../contexts/ThemeContext';

type PollFilter = 'ALL' | ResolvedPollStatus;

function formatCountdownAndDeadline(closesAt?: string, nowMs: number = Date.now(), isClosed: boolean = false) {
  if (!closesAt) {
    return {
      countdown: isClosed ? 'Voting closed' : 'Ongoing',
      deadline: isClosed ? 'Closed' : 'No deadline set',
    };
  }

  const endMs = Date.parse(closesAt);
  if (Number.isNaN(endMs)) {
    return {
      countdown: isClosed ? 'Voting closed' : 'Open',
      deadline: '',
    };
  }

  const formattedDate = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(endMs));

  const diff = endMs - nowMs;
  if (diff <= 0 || isClosed) {
    return {
      countdown: 'Voting ended',
      deadline: `Closed ${formattedDate}`,
    };
  }

  const totalSeconds = Math.floor(diff / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  let countdown = '';
  if (days > 0) {
    countdown = `${days}d ${hours}h ${minutes}m left`;
  } else if (hours > 0) {
    countdown = `${hours}h ${minutes}m ${seconds}s left`;
  } else {
    countdown = `${minutes}m ${seconds}s left`;
  }

  return {
    countdown,
    deadline: `Closes ${formattedDate}`,
  };
}

export const FeatureBar: React.FC = () => {
  const queryClient = useQueryClient();
  const { isDark } = useTheme();

  const voterToken = useMemo(() => getOrCreateVoterToken(), []);

  const { data: dbPolls, isLoading } = useCulturePolls();
  const { data: pollsTheme } = usePollsTheme();
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [filter, setFilter] = useState<PollFilter>('ALL');
  const [myVotes, setMyVotes] = useState<Record<string, string>>(() => getSavedUserPollVotes());
  const [peekPollIds, setPeekPollIds] = useState<Record<string, boolean>>({});
  const [submittingPollId, setSubmittingPollId] = useState<string | null>(null);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [statusMessage, setStatusMessage] = useState<Record<string, { text: string; isError?: boolean }>>({});
  const pollsTrackRef = useRef<HTMLDivElement>(null);
  const [activeMobilePollIdx, setActiveMobilePollIdx] = useState(0);

  const allPolls: CulturePoll[] = useMemo(() => {
    const source = Array.isArray(dbPolls) ? dbPolls : [];
    return source
      .filter((p) => Boolean(p.question?.trim()))
      .map((p) => ({
        ...p,
        options: (p.options || []).filter((o) => Boolean(o.title?.trim())),
      }))
      .filter((p) => p.options.length >= 2);
  }, [dbPolls]);

  const hasActivePolls = useMemo(
    () => allPolls.some((p) => resolvePollStatus(p, nowMs) !== 'CLOSED'),
    [allPolls, nowMs]
  );

  const { data: votesData } = useCulturePollVotes({ hasActivePolls });
  const { data: remoteMyVotes } = useMyRemotePollVotes(voterToken, currentUserId);

  // Tick every second for accurate countdown timers & automatic poll expiry
  useEffect(() => {
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(interval);
  }, []);

  // Track signed-in user id so authenticated voters stay synced across devices
  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      setCurrentUserId(data?.user?.id || null);
    });
  }, []);

  // Reconcile confirmed remote votes when get_culture_poll_state returns
  useEffect(() => {
    if (remoteMyVotes?.rpcAvailable && remoteMyVotes.myVotes) {
      setMyVotes(remoteMyVotes.myVotes);
    }
  }, [remoteMyVotes]);

  // Refresh confirmed vote choices when synced across same-browser tabs
  useEffect(() => {
    const syncLocalState = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      if (detail?.event === 'votes_reset') {
        queryClient.invalidateQueries({ queryKey: ['culture-my-votes'] });
        if (detail.pollId) {
          setMyVotes((prev) => {
            const next = { ...prev };
            delete next[detail.pollId];
            return next;
          });
        }
        return;
      }
      setMyVotes(getSavedUserPollVotes());
    };
    window.addEventListener(LOCAL_POLL_SYNC_EVENT, syncLocalState);
    return () => window.removeEventListener(LOCAL_POLL_SYNC_EVENT, syncLocalState);
  }, [queryClient]);

  const enrichedPolls = useMemo(() => {
    const tallies: TallyMap = votesData?.tallies || {};

    return allPolls.map((poll) => {
      const status = resolvePollStatus(poll, nowMs);
      const counts: Record<string, number> = {};
      const pollTallies = tallies[poll.id] || {};
      const userVotedOptionId: string | null = myVotes[poll.id] || null;

      for (const opt of poll.options) {
        counts[opt.id] = Number(pollTallies[opt.id] || 0);
      }

      let total = 0;
      let maxVotes = 0;
      for (const opt of poll.options) {
        const c = counts[opt.id] || 0;
        total += c;
        if (c > maxVotes) {
          maxVotes = c;
        }
      }

      const leadingIds =
        maxVotes > 0
          ? poll.options.filter((opt) => (counts[opt.id] || 0) === maxVotes).map((opt) => opt.id)
          : [];

      const winningOptions =
        status === 'CLOSED' && maxVotes > 0
          ? poll.options.filter((opt) => (counts[opt.id] || 0) === maxVotes)
          : [];

      return {
        poll,
        status,
        counts,
        total,
        maxVotes,
        leadingIds,
        winningOptions,
        userVotedOptionId,
      };
    });
  }, [allPolls, votesData, myVotes, nowMs]);

  const summaryStats = useMemo(() => {
    let totalVotes = 0;
    let liveCount = 0;
    let openCount = 0;
    let closedCount = 0;

    for (const item of enrichedPolls) {
      totalVotes += item.total;
      if (item.status === 'LIVE') liveCount += 1;
      else if (item.status === 'OPEN') openCount += 1;
      else closedCount += 1;
    }

    return {
      totalVotes,
      activePolls: liveCount + openCount,
      liveCount,
      openCount,
      closedCount,
    };
  }, [enrichedPolls]);

  const filteredPolls = useMemo(() => {
    const statusPriority: Record<ResolvedPollStatus, number> = {
      LIVE: 0,
      OPEN: 1,
      CLOSED: 2,
    };
    const list =
      filter === 'ALL'
        ? enrichedPolls
        : enrichedPolls.filter((item) => item.status === filter);
    return [...list].sort((a, b) => statusPriority[a.status] - statusPriority[b.status]);
  }, [enrichedPolls, filter]);

  useEffect(() => {
    setActiveMobilePollIdx(0);
    if (pollsTrackRef.current) {
      pollsTrackRef.current.scrollTo({ left: 0, behavior: 'auto' });
    }
  }, [filter]);

  const handlePollsTrackScroll = () => {
    const container = pollsTrackRef.current;
    if (!container || filteredPolls.length <= 1) return;
    const children = Array.from(container.children) as HTMLElement[];
    if (children.length === 0) return;

    const scrollLeft = container.scrollLeft;
    let closestIdx = 0;
    let minDiff = Infinity;
    const baseOffset = children[0].offsetLeft;
    children.forEach((child, idx) => {
      const diff = Math.abs(child.offsetLeft - baseOffset - scrollLeft);
      if (diff < minDiff) {
        minDiff = diff;
        closestIdx = idx;
      }
    });
    if (closestIdx !== activeMobilePollIdx) {
      setActiveMobilePollIdx(closestIdx);
    }
  };

  const scrollToPollIndex = (targetIdx: number) => {
    const container = pollsTrackRef.current;
    if (!container) return;
    const clamped = Math.max(0, Math.min(filteredPolls.length - 1, targetIdx));
    const children = Array.from(container.children) as HTMLElement[];
    const targetEl = children[clamped];
    if (targetEl) {
      const baseOffset = children[0]?.offsetLeft || 0;
      container.scrollTo({
        left: targetEl.offsetLeft - baseOffset,
        behavior: 'smooth',
      });
      setActiveMobilePollIdx(clamped);
    }
  };


  const handleVote = async (poll: CulturePoll, optionId: string) => {
    const resolved = resolvePollStatus(poll, Date.now());
    if (resolved === 'CLOSED') {
      setStatusMessage((prev) => ({
        ...prev,
        [poll.id]: {
          text: 'This poll has closed and is no longer accepting votes.',
          isError: true,
        },
      }));
      return;
    }

    if (myVotes[poll.id]) {
      return;
    }

    setSubmittingPollId(poll.id);
    setStatusMessage((prev) => {
      const next = { ...prev };
      delete next[poll.id];
      return next;
    });

    try {
      const result = await castCulturePollVote(poll, optionId);

      if (result.ok) {
        const confirmedId = result.votedOptionId || optionId;
        setMyVotes((prev) => ({ ...prev, [poll.id]: confirmedId }));

        if (result.tallies && result.tallies.length > 0) {
          queryClient.setQueryData<{ tallies: TallyMap; tableAvailable: boolean }>(
            ['culture-poll-tallies'],
            (prev) => mergePollTallyRows(prev, poll.id, result.tallies!)
          );
        }
        void queryClient.invalidateQueries({ queryKey: ['culture-poll-tallies'] });
        return;
      }

      if (result.alreadyVoted) {
        const confirmedId = result.votedOptionId || optionId;
        setMyVotes((prev) => ({ ...prev, [poll.id]: confirmedId }));
        if (result.tallies && result.tallies.length > 0) {
          queryClient.setQueryData<{ tallies: TallyMap; tableAvailable: boolean }>(
            ['culture-poll-tallies'],
            (prev) => mergePollTallyRows(prev, poll.id, result.tallies!)
          );
        }
        setStatusMessage((prev) => ({
          ...prev,
          [poll.id]: {
            text: result.error || 'Your previous vote for this poll is already recorded.',
            isError: false,
          },
        }));
        return;
      }

      if (result.expired) {
        void queryClient.invalidateQueries({ queryKey: ['homepage-culture-polls'] });
      }

      // Never falsely confirm on failure — show clear retry message
      setStatusMessage((prev) => ({
        ...prev,
        [poll.id]: {
          text:
            result.error ||
            'Could not save your vote due to a connection issue. Please tap again to retry.',
          isError: true,
        },
      }));
    } finally {
      setSubmittingPollId(null);
    }
  };

  const glassConfig = parseExperiencesGlassConfig(pollsTheme);
  const glassStyles = computeExperiencesGlassStyles(glassConfig, isDark);

  if (isLoading && !dbPolls) {
    return (
      <section className="py-12 sm:py-16 relative z-20 flex justify-center transition-colors duration-300">
        <div className="w-8 h-8 border-4 border-[#E67A3A] border-t-transparent rounded-full animate-spin" />
      </section>
    );
  }

  return (
    <section
      id="culture-updates"
      className="bg-transparent text-slate-900 dark:text-[#F4E8D2] py-12 sm:py-16 lg:py-20 relative z-20 font-['Poppins',sans-serif] overflow-hidden transition-colors duration-300"
    >
      {/* Subtle atmospheric accent glow */}
      <div className="absolute inset-0 pointer-events-none z-0 overflow-hidden">
        <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-full sm:w-[860px] h-[340px] sm:h-[440px] bg-[#E67A3A]/10 dark:bg-[#E67A3A]/8 blur-[120px] rounded-full" />
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        {/* Top Hero Header & Frosted Community Statistics */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-stretch mb-8 sm:mb-10">
          <div className="lg:col-span-7 flex flex-col justify-center">
            <p className="text-xs sm:text-sm font-bold uppercase tracking-[0.14em] text-[#D85A17] dark:text-[#FF9E64] mb-2">
              Your Voice. Your Choice. &middot; Official Awards Voting
            </p>
            <h2 className="font-black text-2xl sm:text-4xl lg:text-[2.65rem] text-slate-900 dark:text-[#F4E8D2] tracking-tight leading-[1.08] text-balance mb-3">
              Certified Adventures <span className="text-gradient-orange">Vuka Mwaka Awards 2026</span>
            </h2>
            <p className="text-sm sm:text-base text-slate-700 dark:text-[#F4E8D2]/85 leading-relaxed max-w-2xl font-['Inter',sans-serif] font-medium">
              Cast one verified vote per category in the Certified Adventures Vuka Mwaka Awards 2026 and follow live community standings.
            </p>
          </div>

          {/* Frosted Glass Community Statistics Panel */}
          <div
            style={glassStyles.cardStyle}
            className="lg:col-span-5 border rounded-2xl p-5 sm:p-6 flex flex-col justify-between transition-all duration-300"
          >
            <div
              style={{ borderColor: glassStyles.dividerColor }}
              className="flex items-center justify-between border-b pb-3 mb-4"
            >
              <span className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-[#F4E8D2]">
                Community Participation
              </span>
              <Users className="w-4 h-4 text-[#E67A3A]" aria-hidden="true" />
            </div>

            <div className="grid grid-cols-3 gap-3 sm:gap-4">
              <div>
                <div className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tabular-nums leading-none">
                  {summaryStats.totalVotes.toLocaleString()}
                </div>
                <div
                  style={{ color: glassStyles.descriptionColor }}
                  className="text-xs mt-1.5 font-['Inter',sans-serif] font-medium"
                >
                  Total Votes
                </div>
              </div>

              <div style={{ borderColor: glassStyles.dividerColor }} className="border-x px-3">
                <div className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tabular-nums leading-none">
                  {summaryStats.activePolls}
                </div>
                <div
                  style={{ color: glassStyles.descriptionColor }}
                  className="text-xs mt-1.5 font-['Inter',sans-serif] font-medium"
                >
                  Active Polls
                </div>
              </div>

              <div className="pl-1">
                <div className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tabular-nums leading-none">
                  {summaryStats.closedCount}
                </div>
                <div
                  style={{ color: glassStyles.descriptionColor }}
                  className="text-xs mt-1.5 font-['Inter',sans-serif] font-medium"
                >
                  Completed
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Status Filter Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6 sm:mb-8">
          <div
            role="tablist"
            aria-label="Filter polls by status"
            style={glassStyles.cardStyle}
            className="inline-flex flex-wrap items-center gap-1 p-1.5 rounded-2xl border transition-all duration-300"
          >
            {(
              [
                { key: 'ALL', label: `All (${enrichedPolls.length})` },
                { key: 'LIVE', label: `Live (${summaryStats.liveCount})` },
                { key: 'OPEN', label: `Open (${summaryStats.openCount})` },
                { key: 'CLOSED', label: `Closed (${summaryStats.closedCount})` },
              ] as { key: PollFilter; label: string }[]
            ).map((tab) => {
              const active = filter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilter(tab.key)}
                  className={`min-h-[40px] px-3.5 sm:px-4 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer tabular-nums ${
                    active
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow-sm'
                      : 'text-slate-700 dark:text-[#F4E8D2]/80 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <span className="text-xs font-medium text-slate-600 dark:text-[#F4E8D2]/75 font-['Inter',sans-serif]">
            One vote per participant &middot; Live updates enabled
          </span>
        </div>

        {/* Empty State when no admin polls exist or filtered tab has none */}
        {allPolls.length === 0 ? (
          <div
            style={glassStyles.cardStyle}
            className="rounded-2xl sm:rounded-3xl border p-8 sm:p-12 text-center transition-all duration-300"
          >
            <div className="w-12 h-12 rounded-xl bg-gradient-to-r from-[#E67A3A] to-[#FF6A00] text-white flex items-center justify-center mx-auto mb-3 shadow-md shadow-[#E67A3A]/25">
              <Vote className="w-6 h-6" aria-hidden="true" />
            </div>
            <p className="text-base sm:text-lg font-bold text-slate-900 dark:text-white mb-1">
              No Vuka Mwaka Awards 2026 polls published yet
            </p>
            <p
              style={{ color: glassStyles.descriptionColor }}
              className="text-sm max-w-md mx-auto font-['Inter',sans-serif]"
            >
              Award categories and nominees added by our admin team will appear right here for voting.
            </p>
          </div>
        ) : filteredPolls.length === 0 ? (
          <div
            style={glassStyles.cardStyle}
            className="rounded-2xl sm:rounded-3xl border p-8 sm:p-12 text-center transition-all duration-300"
          >
            <p className="text-base font-bold text-slate-900 dark:text-white mb-1">
              No {filter.toLowerCase()} polls right now
            </p>
            <p
              style={{ color: glassStyles.descriptionColor }}
              className="text-sm mb-4 font-['Inter',sans-serif]"
            >
              Switch tabs to view other active or completed community polls.
            </p>
            <button
              type="button"
              onClick={() => setFilter('ALL')}
              className="min-h-[44px] px-5 rounded-xl bg-gradient-to-r from-[#E67A3A] to-[#FF6A00] hover:from-[#FF6A00] hover:to-[#ff8524] text-white text-sm font-semibold shadow-md shadow-[#E67A3A]/25 transition-all cursor-pointer"
            >
              Show All Polls
            </button>
          </div>
        ) : (
          <div>
            {filteredPolls.length > 1 && (
              <div className="md:hidden flex items-center justify-between gap-3 mb-3">
                <div className="text-xs font-semibold text-slate-700 dark:text-[#F4E8D2]/85 tabular-nums">
                  Poll {activeMobilePollIdx + 1} of {filteredPolls.length}
                  <span className="text-slate-500 dark:text-[#F4E8D2]/60 font-normal">
                    {' '}&middot; Swipe left to vote
                  </span>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => scrollToPollIndex(activeMobilePollIdx - 1)}
                    disabled={activeMobilePollIdx === 0}
                    aria-label="Previous poll"
                    style={glassStyles.cardStyle}
                    className="w-11 h-11 rounded-xl border flex items-center justify-center text-slate-900 dark:text-white disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed transition-opacity"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollToPollIndex(activeMobilePollIdx + 1)}
                    disabled={activeMobilePollIdx >= filteredPolls.length - 1}
                    aria-label="Next poll"
                    style={glassStyles.cardStyle}
                    className="w-11 h-11 rounded-xl border flex items-center justify-center text-slate-900 dark:text-white disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed transition-opacity"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            <div
              ref={pollsTrackRef}
              onScroll={handlePollsTrackScroll}
              className={
                filteredPolls.length === 1
                  ? 'grid grid-cols-1 max-w-3xl gap-5 sm:gap-8'
                  : 'flex overflow-x-auto snap-x snap-mandatory gap-4 -mx-4 px-4 scroll-px-4 pb-3 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden md:mx-0 md:px-0 md:pb-0 md:grid md:grid-cols-2 md:gap-6 lg:gap-8 md:overflow-visible'
              }
            >
              {filteredPolls.map(
                (
                  {
                    poll,
                    status,
                    counts,
                    total,
                    leadingIds,
                    winningOptions,
                    userVotedOptionId,
                  },
                  pollIdx
                ) => {
                  const isClosed = status === 'CLOSED';
                  const hasVoted = Boolean(userVotedOptionId);
                  const showResults = hasVoted || isClosed || Boolean(peekPollIds[poll.id]);
                  const timeInfo = formatCountdownAndDeadline(poll.closes_at, nowMs, isClosed);
                  const selectedOption = poll.options.find((o) => o.id === userVotedOptionId);

                  return (
                    <motion.article
                      key={poll.id}
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.3, delay: Math.min(pollIdx * 0.04, 0.2) }}
                      style={glassStyles.cardStyle}
                      className={`${
                        filteredPolls.length === 1
                          ? 'w-full'
                          : 'shrink-0 w-[86vw] max-w-[380px] snap-start md:w-full md:max-w-none md:shrink'
                      } rounded-2xl sm:rounded-3xl p-5 sm:p-7 border flex flex-col justify-between transition-all duration-300 ${
                        isClosed
                          ? 'opacity-90'
                          : 'hover:-translate-y-0.5 hover:border-[#E67A3A]/60'
                      }`}
                    >
                    <div>
                      {/* Clean Unboxed Status, Category & Deadline Metadata */}
                      <div
                        style={{ borderColor: glassStyles.dividerColor }}
                        className="flex flex-wrap items-center justify-between gap-2 pb-3.5 sm:pb-4 mb-3.5 sm:mb-4 border-b"
                      >
                        <div className="flex items-center gap-2 text-xs font-bold">
                          {status === 'LIVE' && (
                            <span className="inline-flex items-center gap-1.5 text-[#D85A17] dark:text-[#FF9E64]">
                              <Radio className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>LIVE</span>
                            </span>
                          )}
                          {status === 'OPEN' && (
                            <span className="inline-flex items-center gap-1.5 text-slate-900 dark:text-white">
                              <Vote className="w-3.5 h-3.5 text-[#E67A3A]" aria-hidden="true" />
                              <span>OPEN</span>
                            </span>
                          )}
                          {status === 'CLOSED' && (
                            <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-[#F4E8D2]/60">
                              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>CLOSED</span>
                            </span>
                          )}
                          {poll.category && (
                            <>
                              <span className="text-slate-400 dark:text-white/25" aria-hidden="true">
                                &middot;
                              </span>
                              <span
                                style={{ color: glassStyles.descriptionColor }}
                                className="font-medium"
                              >
                                {poll.category}
                              </span>
                            </>
                          )}
                        </div>

                        <div
                          style={{ color: glassStyles.descriptionColor }}
                          className="flex items-center gap-1.5 text-xs font-medium tabular-nums"
                        >
                          <Clock className="w-3.5 h-3.5 text-[#E67A3A] shrink-0" aria-hidden="true" />
                          <span>{timeInfo.countdown}</span>
                        </div>
                      </div>

                      {/* Poll Heading & Description */}
                      <h3 className="font-bold text-lg sm:text-2xl text-slate-900 dark:text-white tracking-tight leading-snug text-balance mb-1.5">
                        {poll.question}
                      </h3>
                      {poll.subtitle && (
                        <p
                          style={{ color: glassStyles.descriptionColor }}
                          className="text-xs sm:text-sm leading-relaxed mb-4 font-['Inter',sans-serif]"
                        >
                          {poll.subtitle}
                        </p>
                      )}

                      {/* Automatic Winner Spotlight when Voting Closes */}
                      {isClosed && (
                        <div className="mb-4 rounded-xl bg-slate-900/90 dark:bg-white/[0.1] backdrop-blur-md border border-slate-900/20 dark:border-white/25 text-white px-4 py-3 flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#E67A3A] to-[#FF6A00] text-white flex items-center justify-center shrink-0">
                              <Trophy className="w-4 h-4" aria-hidden="true" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-[11px] font-semibold text-neutral-300">
                                {winningOptions.length > 1 ? 'Tied Winners' : 'Winning Choice'}
                              </div>
                              <div className="text-sm font-bold text-white truncate">
                                {winningOptions.length > 0
                                  ? winningOptions.map((w) => w.title).join(' & ')
                                  : 'No votes were recorded'}
                              </div>
                            </div>
                          </div>
                          {winningOptions.length > 0 && total > 0 && (
                            <span className="text-sm font-black text-white tabular-nums shrink-0">
                              {Math.round(((counts[winningOptions[0].id] || 0) / total) * 100)}%
                            </span>
                          )}
                        </div>
                      )}

                      {/* Post-Vote Confirmation Banner */}
                      {hasVoted && selectedOption && (
                        <div className="mb-4 rounded-xl border border-[#E67A3A]/35 bg-[#E67A3A]/10 dark:bg-[#E67A3A]/15 px-4 py-3 flex items-center gap-2.5 text-xs sm:text-sm font-semibold text-slate-900 dark:text-white">
                          <CheckCircle2 className="w-4 h-4 text-[#E67A3A] shrink-0" aria-hidden="true" />
                          <span>
                            Vote confirmed for <strong>{selectedOption.title}</strong>
                          </span>
                        </div>
                      )}

                      {statusMessage[poll.id]?.text && (
                        <p
                          role="status"
                          className={`mb-3 text-xs font-semibold rounded-lg px-3 py-2 ${
                            statusMessage[poll.id].isError
                              ? 'bg-red-50/85 dark:bg-red-950/60 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-500/35'
                              : 'text-slate-900 dark:text-white bg-slate-900/5 dark:bg-white/10'
                          }`}
                        >
                          {statusMessage[poll.id].text}
                        </p>
                      )}

                      {/* Touch-Friendly Voting Options */}
                      <div className="space-y-3 mt-3">
                        {poll.options.map((opt) => {
                          const count = counts[opt.id] || 0;
                          const pct = total > 0 ? Math.round((count / total) * 100) : 0;
                          const isSelected = userVotedOptionId === opt.id;
                          const isLeading = showResults && leadingIds.includes(opt.id) && total > 0;
                          const isDisabled = hasVoted || isClosed || submittingPollId === poll.id;
                          const imageBroken = !opt.image_url || Boolean(failedImages[opt.id]);

                          return (
                            <button
                              key={opt.id}
                              type="button"
                              disabled={isDisabled}
                              onClick={() => handleVote(poll, opt.id)}
                              aria-pressed={isSelected}
                              className={`relative w-full min-h-[76px] sm:min-h-[84px] text-left rounded-xl border overflow-hidden transition-all duration-200 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E67A3A] ${
                                isSelected || isLeading
                                  ? 'border-[#E67A3A] dark:border-[#FF9E64] bg-[#E67A3A]/10 dark:bg-[#E67A3A]/15 shadow-sm'
                                  : isDisabled
                                  ? 'border-slate-900/10 dark:border-white/12 bg-white/40 dark:bg-white/[0.03] opacity-90'
                                  : 'border-slate-900/12 dark:border-white/18 bg-white/55 dark:bg-white/[0.05] hover:border-[#E67A3A]/70 hover:bg-white/80 dark:hover:bg-white/[0.1] cursor-pointer active:scale-[0.99]'
                              }`}
                            >
                              {/* GPU-Accelerated Animated Percentage Progress Bar (transform: scaleX) */}
                              <motion.div
                                initial={{ scaleX: 0 }}
                                animate={{ scaleX: showResults ? pct / 100 : 0 }}
                                transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                                className={`absolute inset-0 origin-left pointer-events-none ${
                                  isSelected || isLeading
                                    ? 'bg-[#E67A3A]/18 dark:bg-[#E67A3A]/28'
                                    : 'bg-slate-900/[0.06] dark:bg-white/[0.08]'
                                }`}
                              />

                              <div className="relative z-10 p-3 sm:p-3.5 flex items-center gap-3 sm:gap-3.5">
                                {/* Relevant Option Thumbnail with Resilient Fallback */}
                                <div className="w-14 h-14 sm:w-20 sm:h-16 rounded-lg overflow-hidden shrink-0 border border-slate-900/10 dark:border-white/15 bg-slate-100 dark:bg-[#08121B]">
                                  {!imageBroken ? (
                                    <img
                                      src={opt.image_url}
                                      alt={opt.title}
                                      referrerPolicy="no-referrer"
                                      loading="lazy"
                                      decoding="async"
                                      onError={() =>
                                        setFailedImages((prev) => ({ ...prev, [opt.id]: true }))
                                      }
                                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                    />
                                  ) : (
                                    <div className="w-full h-full bg-gradient-to-br from-[#08121B] via-[#102436] to-[#1a110a] flex items-center justify-center text-[#FF9E64]">
                                      <Compass className="w-5 h-5" aria-hidden="true" />
                                    </div>
                                  )}
                                </div>

                                {/* Title & Short Description */}
                                <div className="flex-1 min-w-0">
                                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                    <span className="font-bold text-sm sm:text-base text-slate-900 dark:text-white leading-snug">
                                      {opt.title}
                                    </span>

                                    {isLeading && (
                                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#D85A17] dark:text-[#FF9E64]">
                                        <Trophy className="w-3 h-3" aria-hidden="true" />
                                        <span>{isClosed ? 'Winner' : 'Leading'}</span>
                                      </span>
                                    )}

                                    {isSelected && (
                                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-900 dark:text-white">
                                        <Check className="w-3 h-3 text-[#E67A3A]" aria-hidden="true" />
                                        <span>Your Vote</span>
                                      </span>
                                    )}
                                  </div>

                                  {opt.subtitle && (
                                    <p
                                      style={{ color: glassStyles.descriptionColor }}
                                      className="text-xs sm:text-sm mt-0.5 line-clamp-2 font-['Inter',sans-serif]"
                                    >
                                      {opt.subtitle}
                                    </p>
                                  )}
                                </div>

                                {/* Percentage & Vote Count or Vote Button */}
                                <div className="shrink-0 pl-2 flex flex-col items-end justify-center">
                                  {showResults ? (
                                    <div className="text-right tabular-nums">
                                      <div
                                        className={`text-base sm:text-lg font-black leading-none ${
                                          isSelected || isLeading
                                            ? 'text-[#D85A17] dark:text-[#FF9E64]'
                                            : 'text-slate-900 dark:text-white'
                                        }`}
                                      >
                                        {pct}%
                                      </div>
                                      <div
                                        style={{ color: glassStyles.descriptionColor }}
                                        className="text-[11px] font-medium mt-1"
                                      >
                                        {count.toLocaleString()} {count === 1 ? 'vote' : 'votes'}
                                      </div>
                                    </div>
                                  ) : (
                                    <span className="min-h-[38px] px-3.5 rounded-xl bg-gradient-to-r from-[#E67A3A] to-[#FF6A00] group-hover:from-[#FF6A00] group-hover:to-[#ff8524] text-white text-xs font-bold inline-flex items-center justify-center shadow-sm shadow-[#E67A3A]/25 transition-all whitespace-nowrap">
                                      {submittingPollId === poll.id ? 'Saving...' : 'Vote'}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Poll Card Footer: Live Total, Deadline & Standings Peek */}
                    <div
                      style={{
                        borderColor: glassStyles.dividerColor,
                        color: glassStyles.descriptionColor,
                      }}
                      className="mt-5 pt-4 border-t flex flex-wrap items-center justify-between gap-2 text-xs font-['Inter',sans-serif] tabular-nums"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {total.toLocaleString()} {total === 1 ? 'vote' : 'votes'}
                        </span>
                        {timeInfo.deadline && (
                          <>
                            <span aria-hidden="true">&middot;</span>
                            <span>{timeInfo.deadline}</span>
                          </>
                        )}
                      </div>

                      {!hasVoted && !isClosed && (
                        <button
                          type="button"
                          onClick={() =>
                            setPeekPollIds((prev) => ({ ...prev, [poll.id]: !prev[poll.id] }))
                          }
                          className="min-h-[36px] px-2 font-semibold text-slate-900 dark:text-white hover:text-[#E67A3A] dark:hover:text-[#FF9E64] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <BarChart3 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{showResults ? 'Hide results' : 'View results'}</span>
                        </button>
                      )}
                    </div>
                  </motion.article>
                );
              }
            )}
            </div>

            {filteredPolls.length > 1 && (
              <div className="md:hidden flex items-center justify-center gap-1.5 mt-2">
                {filteredPolls.map((item, idx) => {
                  const active = idx === activeMobilePollIdx;
                  return (
                    <button
                      key={item.poll.id}
                      type="button"
                      onClick={() => scrollToPollIndex(idx)}
                      aria-label={`Go to poll ${idx + 1}`}
                      className="min-h-[44px] px-1.5 flex items-center justify-center cursor-pointer"
                    >
                      <span
                        className={`block h-1.5 rounded-full transition-all duration-200 ${
                          active
                            ? 'w-6 bg-[#E67A3A]'
                            : 'w-2 bg-slate-400/50 dark:bg-white/25'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
