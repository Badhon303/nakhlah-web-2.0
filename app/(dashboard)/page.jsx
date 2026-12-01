"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ZigzagPath } from "./components/ZigzagPath";
import { UserStats } from "./components/UserStats";
import { DailyQuests } from "./components/DailyQuests";
import { ProfileSection } from "./components/ProfileSection";
import { LeaderboardCard } from "./components/LeaderboardCard";
import { JourneyErrorFallback } from "./components/JourneyErrorFallback";
import { PageLoader } from "@/components/nakhlah/PageLoader";
import { UnitBasedBackground } from "@/components/nakhlah/UnitBasedBackground";
import { Trophy } from "@/components/icons/Trophy";
import { useSession } from "next-auth/react";
import { getSessionToken, isSessionValid } from "@/lib/authUtils";
import { getUserKey } from "@/lib/userKey";
import { hasOpenedGiftBox } from "@/lib/gamification";
import { useJourneyStore } from "@/stores/useJourneyStore";
import { useProfileStore } from "@/stores/useProfileStore";

const JOURNEY_REFRESH_FLAG_KEY = "nakhlah:journey-needs-refresh";
const COMPLETED_FINAL_TASK_STORAGE_KEY = "nakhlah:completed-final-task-v1";
const FINAL_TASK_POSITION_STORAGE_KEY = "nakhlah:final-task-position-v1";

const matchesOrder = (left, right) =>
  left !== null &&
  left !== undefined &&
  right !== null &&
  right !== undefined &&
  Number.isFinite(Number(left)) &&
  Number.isFinite(Number(right)) &&
  Number(left) === Number(right);

const sortByOrder = (items, key) =>
  [...(items || [])].sort((a, b) => (a?.[key] || 0) - (b?.[key] || 0));

const toOrder = (value) => {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : Number.NaN;
};

const buildJourneyView = (
  journey,
  currentProgress,
  profileData,
  completedFinalTaskPosition,
) => {
  const sections = [];
  const nodes = [];
  const levelOrder = toOrder(currentProgress?.levelOrder);
  const unitOrder = toOrder(currentProgress?.unitOrder);
  const taskOrder = toOrder(currentProgress?.taskOrder);
  const sortedLevels = sortByOrder(journey?.levels, "levelOrder");
  const orderedTaskEntries = sortedLevels.flatMap((level) =>
    sortByOrder(level?.units, "unitOrder").flatMap((unit) =>
      sortByOrder(unit?.tasks, "taskOrder").map((task) => ({ level, unit, task })),
    ),
  );
  const finalActualTaskEntry = orderedTaskEntries
    .filter(({ task }) => !task?.giftBox)
    .slice(-1)[0];
  const finalActualTask = finalActualTaskEntry?.task;
  const finalTaskPosition = finalActualTaskEntry
    ? {
        levelOrder: finalActualTaskEntry.level?.levelOrder,
        unitOrder: finalActualTaskEntry.unit?.unitOrder,
        taskOrder: finalActualTask?.taskOrder,
        taskId: finalActualTask?.id,
      }
    : null;
  const hasServerConfirmedFinalCompletion =
    Boolean(finalActualTaskEntry && completedFinalTaskPosition) &&
    (String(completedFinalTaskPosition?.taskId || "") ===
      String(finalActualTask?.id || "") ||
      (matchesOrder(
        completedFinalTaskPosition?.levelOrder,
        finalTaskPosition?.levelOrder,
      ) &&
        matchesOrder(
          completedFinalTaskPosition?.unitOrder,
          finalTaskPosition?.unitOrder,
        ) &&
        matchesOrder(
          completedFinalTaskPosition?.taskOrder,
          finalTaskPosition?.taskOrder,
        )));
  const hasExplicitProgress =
    Number.isFinite(unitOrder) && Number.isFinite(taskOrder);

  sortedLevels.forEach((level) => {
    const units = sortByOrder(level?.units, "unitOrder");
    const levelOrderValue = toOrder(level.levelOrder);

    units.forEach((unit) => {
      const sectionId = `${level.id}-${unit.id}`;
      const unitOrderValue = toOrder(unit.unitOrder);
      const isEarlierLevel =
        hasExplicitProgress && levelOrderValue < levelOrder;
      const isCurrentLevel =
        hasExplicitProgress && levelOrderValue === levelOrder;
      const isEarlierUnitInCurrentLevel =
        hasExplicitProgress && isCurrentLevel && unitOrderValue < unitOrder;
      const isEarlierUnit = isEarlierLevel || isEarlierUnitInCurrentLevel;
      const isCurrentUnit =
        hasExplicitProgress && isCurrentLevel && unitOrderValue === unitOrder;

      const unitUnlocked =
        !hasExplicitProgress ||
        isEarlierUnit ||
        isCurrentUnit ||
        unit?.inProgressOrCompleted ||
        level?.inProgressOrCompleted;

      const unitLocked = !unitUnlocked;

      sections.push({
        id: sectionId,
        name: unit.title,
        unitOrder: unit.unitOrder,
        levelOrder: level.levelOrder,
        levelName: level.title,
        colorIndex: level.levelOrder,
      });

      const tasks = sortByOrder(unit?.tasks, "taskOrder");
      const lastActiveIndex = tasks
        .map((task) => Boolean(task?.inProgressOrCompleted))
        .lastIndexOf(true);

      tasks.forEach((task, index) => {
        const hasTaskProgress = lastActiveIndex >= 0;
        const taskOrderValue = toOrder(task.taskOrder);
        const isGiftBox = Boolean(task?.giftBox);
        const isJourneyFinalTask =
          !isGiftBox && String(task.id) === String(finalActualTask?.id || "");
        const isEarlierTaskInCurrentUnit =
          hasExplicitProgress &&
          isCurrentUnit &&
          taskOrderValue < taskOrder;
        const isCurrentTask =
          hasExplicitProgress &&
          isCurrentUnit &&
          taskOrderValue === taskOrder;

        let isCompleted =
          (hasExplicitProgress &&
            (isEarlierUnit || isEarlierTaskInCurrentUnit)) ||
          (!hasExplicitProgress && hasTaskProgress && index < lastActiveIndex);

        let isCurrent =
          (hasExplicitProgress && isCurrentTask) ||
          (!hasExplicitProgress &&
            hasTaskProgress &&
            index === lastActiveIndex);

        if (
          !hasExplicitProgress &&
          !hasTaskProgress &&
          !unitLocked &&
          index === 0
        ) {
          isCurrent = true;
        }

        // Reaching a gift box only unlocks it. The claim request is what opens it.
        if (task?.inProgressOrCompleted && !isCurrent && !isGiftBox) {
          isCompleted = true;
        }

        let isLocked =
          unitLocked ||
          (!task?.inProgressOrCompleted && !isCurrent && !isCompleted);

        if (unitLocked) {
          isCurrent = false;
          isCompleted = false;
        }

        if (hasServerConfirmedFinalCompletion && isJourneyFinalTask) {
          isCompleted = true;
          isCurrent = false;
          isLocked = false;
        }

        const type = isGiftBox ? "trophy" : "lesson";
        const isGiftOpened = isGiftBox && hasOpenedGiftBox(profileData, task.id);

        nodes.push({
          id: `${sectionId}-${task.id}`,
          apiId: task.id,
          type,
          title: task.title,
          isCompleted,
          isCurrent,
          isLocked,
          isGiftOpened,
          isJourneyFinal: isJourneyFinalTask,
          icon: isGiftBox ? <Trophy size="xl" /> : null,
          level: unit.unitOrder,
          sectionId,
        });
      });
    });
  });

  return { sections, nodes, finalTaskPosition };
};

export default function LearnPage() {
  const [loadError, setLoadError] = useState("");
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const { data: session, status } = useSession();
  const [completedFinalTaskPosition, setCompletedFinalTaskPosition] =
    useState(null);
  const journeyData = useJourneyStore((state) => state.journeyData);
  const isJourneyLoading = useJourneyStore((state) => state.isLoading);
  const fetchJourney = useJourneyStore((state) => state.fetchJourneyStructure);
  const invalidateJourney = useJourneyStore((state) => state.invalidate);
  const clearJourney = useJourneyStore((state) => state.clear);
  const profileData = useProfileStore((state) => state.profile);
  const isProfileLoading = useProfileStore((state) => state.isLoading);
  const fetchProfile = useProfileStore((state) => state.fetchMyProfile);
  const invalidateProfile = useProfileStore((state) => state.invalidate);
  const clearProfile = useProfileStore((state) => state.clear);
  const userKey = getUserKey(session);

  useEffect(() => {
    if (status === "loading" || typeof window === "undefined") return;
    const storedCompletion = sessionStorage.getItem(
      COMPLETED_FINAL_TASK_STORAGE_KEY,
    );
    if (!storedCompletion) {
      setCompletedFinalTaskPosition(null);
      return;
    }
    try {
      const completion = JSON.parse(storedCompletion);
      if (
        isSessionValid(session) &&
        completion?.completed === true &&
        completion?.userKey === getUserKey(session) &&
        (completion?.taskId ||
          (completion?.progression?.to === null &&
            completion?.progression?.from))
      ) {
        setCompletedFinalTaskPosition(
          completion.taskId
            ? { taskId: completion.taskId }
            : completion.progression.from,
        );
      } else {
        sessionStorage.removeItem(COMPLETED_FINAL_TASK_STORAGE_KEY);
        setCompletedFinalTaskPosition(null);
      }
    } catch {
      sessionStorage.removeItem(COMPLETED_FINAL_TASK_STORAGE_KEY);
      setCompletedFinalTaskPosition(null);
    }
  }, [session, status]);

  const loadJourney = useCallback(
    async (forceRefresh = false) => {
      try {
        setLoadError("");

        if (status === "loading") return;
        if (status === "unauthenticated" || !session?.accessToken) {
          clearJourney();
          clearProfile();
          throw new Error("Please login to view your journey.");
        }

        const token = getSessionToken(session);
        const userKey = getUserKey(session);
        const [profileResult, journeyResult] = await Promise.all([
          fetchProfile(token, forceRefresh, userKey),
          fetchJourney(token, forceRefresh, userKey),
        ]);

        if (!journeyResult.success) {
          throw new Error(
            journeyResult.error || "Failed to load journey structure",
          );
        }

        if (!profileResult.success && !profileResult.fromCache) {
          throw new Error(profileResult.error || "Failed to load profile");
        }
      } catch (error) {
        setLoadError(error?.message || "Unable to load journey structure");
      }
    },
    [clearJourney, clearProfile, fetchJourney, fetchProfile, session, status],
  );

  useEffect(() => {
    const handleLogoutStarted = () => setIsLoggingOut(true);

    window.addEventListener("nakhlah:logout-started", handleLogoutStarted);
    return () =>
      window.removeEventListener("nakhlah:logout-started", handleLogoutStarted);
  }, []);

  useEffect(() => {
    const shouldForceRefresh =
      typeof window !== "undefined" &&
      sessionStorage.getItem(JOURNEY_REFRESH_FLAG_KEY) === "true";

    if (shouldForceRefresh && typeof window !== "undefined") {
      invalidateJourney();
      invalidateProfile();
      sessionStorage.removeItem(JOURNEY_REFRESH_FLAG_KEY);
    }

    loadJourney(shouldForceRefresh);
  }, [loadJourney]);

  useEffect(() => {
    if (typeof window === "undefined") return undefined;

    const handleJourneyUpdated = () => {
      invalidateJourney();
      invalidateProfile();
      loadJourney(true);
    };

    window.addEventListener("nakhlah:journey-updated", handleJourneyUpdated);
    return () => {
      window.removeEventListener(
        "nakhlah:journey-updated",
        handleJourneyUpdated,
      );
    };
  }, [invalidateJourney, invalidateProfile, loadJourney]);

  const { levels, lessons, finalTaskPosition } = useMemo(() => {
    const { sections, nodes, finalTaskPosition } = buildJourneyView(
      journeyData || {},
      profileData?.currentProgress || null,
      profileData,
      completedFinalTaskPosition,
    );
    return { levels: sections, lessons: nodes, finalTaskPosition };
  }, [journeyData, profileData, completedFinalTaskPosition]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (isSessionValid(session) && finalTaskPosition) {
      sessionStorage.setItem(
        FINAL_TASK_POSITION_STORAGE_KEY,
        JSON.stringify({ ...finalTaskPosition, userKey }),
      );
    } else if (status === "unauthenticated") {
      sessionStorage.removeItem(FINAL_TASK_POSITION_STORAGE_KEY);
    }
  }, [finalTaskPosition, session, status, userKey]);

  const isLoading =
    status === "loading" ||
    ((isJourneyLoading || isProfileLoading) && lessons.length === 0);

  if (isLoggingOut) {
    return <div className="min-h-screen bg-background" />;
  }

  return (
    <div className="text-foreground min-h-screen no-scrollbar">
      <PageLoader isLoading={isLoading} />

      {/* Background that shifts with scroll - Unit based */}
      <UnitBasedBackground
        levels={levels}
        className="min-h-screen no-scrollbar"
      >
        <main className="w-full px-4 lg:px-6 lg:py-6 no-scrollbar">
          <div className="flex flex-col lg:flex-row gap-6 lg:gap-8 no-scrollbar">
            {/* Left side: Pathway */}
            <div className="lg:flex-1 lg:min-w-0 relative">
              {loadError ? (
                <JourneyErrorFallback
                  error={loadError}
                  onRetry={() => loadJourney(true)}
                />
              ) : (
                <ZigzagPath
                  lessons={lessons}
                  levels={levels}
                  isLoading={isLoading}
                />
              )}
            </div>

            {/* Right side: Sticky sidebar */}
            <div className="hidden lg:block lg:w-[300px] xl:w-[320px] 2xl:w-[350px] lg:shrink-0 lg:mr-6 xl:mr-8 lg:sticky lg:top-6 lg:self-start lg:h-[calc(100vh-48px)] lg:overflow-y-auto no-scrollbar space-y-6 !bg-none">
              <UserStats />
              <DailyQuests />
              <LeaderboardCard />
              <ProfileSection />
            </div>
          </div>
        </main>
      </UnitBasedBackground>
    </div>
  );
}
