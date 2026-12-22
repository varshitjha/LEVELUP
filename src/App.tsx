import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MotionConfig } from 'framer-motion';
import { Sidebar } from './components/layout/Sidebar';
import { TopBar } from './components/layout/TopBar';
import { NAV_MODULES } from './components/layout/navConfig';
import { CommandCenter } from './components/command/CommandCenter';
import {
  DEFAULT_UI_PREFERENCES,
  type DashboardObjectiveDto,
  type DashboardOverviewDto,
  type DashboardUiPreferences,
} from './components/command/types';
import { AuthGate } from './components/mission-control/AuthGate';
import { ApiClientError, missionControlApi } from './components/mission-control/api';
import { DetailDrawer } from './components/mission-control/DetailDrawer';
import { GoalModal, MissionModal, ObjectiveModal, SkillModal } from './components/mission-control/EntityModals';

const MissionControl = lazy(() =>
  import('./components/mission-control/MissionControl').then((m) => ({
    default: m.MissionControl,
  }))
);
const SkillEngine = lazy(() =>
  import('./components/skills/SkillEngine').then((m) => ({
    default: m.SkillEngine,
  }))
);
const PerformanceIntelligence = lazy(() =>
  import('./components/performance/PerformanceIntelligence').then((m) => ({
    default: m.PerformanceIntelligence,
  }))
);
const FocusStudio = lazy(() =>
  import('./components/focus/FocusStudio').then((m) => ({
    default: m.FocusStudio,
  }))
);
const AchievementsPage = lazy(() =>
  import('./components/achievements/AchievementsPage').then((m) => ({
    default: m.AchievementsPage,
  }))
);
const StudyPlannerPage = lazy(() =>
  import('./components/planner/StudyPlannerPage').then((m) => ({
    default: m.StudyPlannerPage,
  }))
);
import type {
  AuthUserDto,
  GoalDto,
  MissionControlTab,
  MissionDto,
  ObjectiveDto,
  SelectedEntity,
  SkillDto,
} from './components/mission-control/types';
import { PhasePreview } from './components/modules/PhasePreview';
import { PreferencesModal } from './components/modals/PreferencesModal';
import { auth, logOutFirebase } from './lib/firebase';
import { formatDateKey } from './lib/metrics';
import type { ModuleId } from './types/domain';

function loadUserPreferences(userId: string): DashboardUiPreferences {
  try {
    const raw = window.localStorage.getItem(`levelup.ui-prefs.v2.${userId}`);
    if (!raw) return DEFAULT_UI_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<DashboardUiPreferences>;
    return {
      dailyObjectiveTarget:
        typeof parsed.dailyObjectiveTarget === 'number' &&
        parsed.dailyObjectiveTarget >= 1 &&
        parsed.dailyObjectiveTarget <= 20
          ? Math.round(parsed.dailyObjectiveTarget)
          : DEFAULT_UI_PREFERENCES.dailyObjectiveTarget,
      weeklyFocusTargetHours:
        typeof parsed.weeklyFocusTargetHours === 'number' &&
        parsed.weeklyFocusTargetHours >= 1 &&
        parsed.weeklyFocusTargetHours <= 80
          ? Math.round(parsed.weeklyFocusTargetHours)
          : DEFAULT_UI_PREFERENCES.weeklyFocusTargetHours,
      notificationsEnabled:
        typeof parsed.notificationsEnabled === 'boolean'
          ? parsed.notificationsEnabled
          : DEFAULT_UI_PREFERENCES.notificationsEnabled,
    };
  } catch {
    return DEFAULT_UI_PREFERENCES;
  }
}

function saveUserPreferences(userId: string, prefs: DashboardUiPreferences): void {
  try {
    window.localStorage.setItem(`levelup.ui-prefs.v2.${userId}`, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

export function App() {
  const [authState, setAuthState] = useState<'checking' | 'unauthenticated' | 'authenticated'>('checking');
  const [authUser, setAuthUser] = useState<AuthUserDto | null>(null);

  const [activeModule, setActiveModule] = useState<ModuleId>('command-center');
  const [mcInitialTab, setMcInitialTab] = useState<MissionControlTab>('objectives');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const [preferences, setPreferences] = useState<DashboardUiPreferences>(DEFAULT_UI_PREFERENCES);

  // Real-time PostgreSQL overview state
  const [overview, setOverview] = useState<DashboardOverviewDto | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const [dataVersion, setDataVersion] = useState(0);
  const [togglingObjectiveId, setTogglingObjectiveId] = useState<string | null>(null);

  // Reference lists for Command Center quick-create modal
  const [refGoals, setRefGoals] = useState<GoalDto[]>([]);
  const [refMissions, setRefMissions] = useState<MissionDto[]>([]);
  const [refSkills, setRefSkills] = useState<SkillDto[]>([]);

  // Shared PostgreSQL drawer & modals for Command Center actions
  const [drawerEntity, setDrawerEntity] = useState<SelectedEntity | null>(null);
  const [drawerRefreshKey, setDrawerRefreshKey] = useState(0);
  const [objectiveModalOpen, setObjectiveModalOpen] = useState(false);
  const [editingObjective, setEditingObjective] = useState<ObjectiveDto | null>(null);
  const [editingGoal, setEditingGoal] = useState<GoalDto | null>(null);
  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [editingMission, setEditingMission] = useState<MissionDto | null>(null);
  const [missionModalOpen, setMissionModalOpen] = useState(false);
  const [editingSkill, setEditingSkill] = useState<SkillDto | null>(null);
  const [skillModalOpen, setSkillModalOpen] = useState(false);

  const [todayKey, setTodayKey] = useState(() => formatDateKey(new Date()));

  const bumpDataVersion = useCallback(() => {
    setDataVersion((v) => v + 1);
    setDrawerRefreshKey((k) => k + 1);
  }, []);

  const overviewReqIdRef = useRef(0);
  const lastFocusSyncRef = useRef(0);

  // Keep todayKey accurate & refresh overview when returning to the visible tab (throttled)
  useEffect(() => {
    const syncDateAndRefresh = () => {
      if (document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (now - lastFocusSyncRef.current < 1500) return;
      lastFocusSyncRef.current = now;
      const next = formatDateKey(new Date());
      setTodayKey((prev) => (prev === next ? prev : next));
      if (authState === 'authenticated') {
        setDataVersion((v) => v + 1);
      }
    };
    window.addEventListener('focus', syncDateAndRefresh);
    document.addEventListener('visibilitychange', syncDateAndRefresh);
    return () => {
      window.removeEventListener('focus', syncDateAndRefresh);
      document.removeEventListener('visibilitychange', syncDateAndRefresh);
    };
  }, [authState]);

  // Initial session check
  useEffect(() => {
    let cancelled = false;
    const checkSession = async () => {
      try {
        const res = await missionControlApi.getMe();
        if (!cancelled) {
          setAuthUser(res.user);
          setPreferences(loadUserPreferences(res.user.id));
          setAuthState('authenticated');
        }
      } catch {
        if (!cancelled) {
          setAuthUser(null);
          setOverview(null);
          setAuthState('unauthenticated');
        }
      }
    };
    void checkSession();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSessionExpired = useCallback(() => {
    overviewReqIdRef.current += 1;
    setAuthUser(null);
    setOverview(null);
    setOverviewError(null);
    setOverviewLoading(false);
    setRefGoals([]);
    setRefMissions([]);
    setRefSkills([]);
    setDrawerEntity(null);
    setObjectiveModalOpen(false);
    setGoalModalOpen(false);
    setMissionModalOpen(false);
    setSkillModalOpen(false);
    setMcInitialTab('objectives');
    setAuthState('unauthenticated');
  }, []);

  const handleAuthenticated = useCallback((user: AuthUserDto) => {
    setAuthUser(user);
    setPreferences(loadUserPreferences(user.id));
    setOverviewError(null);
    setAuthState('authenticated');
    setDataVersion((v) => v + 1);
  }, []);

  const handleLogout = useCallback(async () => {
    try {
      await missionControlApi.logout();
    } catch {
      // Clear client state even if session already expired
    }
    if (auth.currentUser) {
      try {
        await logOutFirebase();
      } catch {
        // Ignore firebase logout errors
      }
    }
    handleSessionExpired();
  }, [handleSessionExpired]);

  // Fetch unified PostgreSQL overview whenever authenticated user or dataVersion changes
  const fetchOverview = useCallback(async () => {
    if (authState !== 'authenticated') return;
    const reqId = ++overviewReqIdRef.current;
    setOverviewLoading(true);
    setOverviewError(null);
    try {
      const tzOffsetMinutes = new Date().getTimezoneOffset();
      const overviewRes = await missionControlApi.getDashboardOverview({
        today: todayKey,
        tzOffsetMinutes,
      });
      if (reqId !== overviewReqIdRef.current) return;
      setOverview(overviewRes);
      setAuthUser((prev) =>
        prev
          ? {
              ...prev,
              name: overviewRes.user.name,
              email: overviewRes.user.email,
              track: overviewRes.user.track,
              pointsBalance: overviewRes.summary.totalPoints,
            }
          : prev
      );

      // Load quick-create modal reference lists independently so they never block the dashboard
      const [goalsResult, missionsResult, skillsResult] = await Promise.allSettled([
        missionControlApi.listGoals({ sort: 'createdAt', order: 'desc' }),
        missionControlApi.listMissions({ sort: 'createdAt', order: 'desc' }),
        missionControlApi.listSkills({ sort: 'name', order: 'asc' }),
      ]);
      if (reqId !== overviewReqIdRef.current) return;
      if (goalsResult.status === 'fulfilled') setRefGoals(goalsResult.value);
      if (missionsResult.status === 'fulfilled') setRefMissions(missionsResult.value);
      if (skillsResult.status === 'fulfilled') setRefSkills(skillsResult.value);
    } catch (err) {
      if (reqId !== overviewReqIdRef.current) return;
      if (err instanceof ApiClientError && err.status === 401) {
        handleSessionExpired();
      } else {
        setOverviewError(
          err instanceof ApiClientError
            ? err.message
            : 'Unable to load dashboard data from PostgreSQL.'
        );
      }
    } finally {
      if (reqId === overviewReqIdRef.current) {
        setOverviewLoading(false);
      }
    }
  }, [authState, todayKey, handleSessionExpired]);

  useEffect(() => {
    void fetchOverview();
  }, [fetchOverview, dataVersion]);

  const handleToggleObjective = useCallback(
    async (obj: DashboardObjectiveDto) => {
      setTogglingObjectiveId(obj.id);
      setOverviewError(null);
      try {
        if (obj.status === 'COMPLETED') {
          await missionControlApi.reopenObjective(obj.id, 'IN_PROGRESS');
        } else {
          await missionControlApi.completeObjective(obj.id);
        }
        bumpDataVersion();
      } catch (err) {
        if (err instanceof ApiClientError && err.status === 401) {
          handleSessionExpired();
        } else {
          setOverviewError(
            err instanceof ApiClientError ? err.message : 'Could not update objective status.'
          );
        }
      } finally {
        setTogglingObjectiveId(null);
      }
    },
    [bumpDataVersion, handleSessionExpired]
  );

  const handleSavePreferences = (next: DashboardUiPreferences) => {
    setPreferences(next);
    if (authUser) {
      saveUserPreferences(authUser.id, next);
    }
  };

  const handleNavigateModule = (
    moduleId: ModuleId,
    focusTab?: MissionControlTab
  ) => {
    if (moduleId === 'mission-control' && focusTab) {
      setMcInitialTab(focusTab);
    }
    setActiveModule(moduleId);
  };

  const activeModuleMeta = useMemo(
    () => NAV_MODULES.find((m) => m.id === activeModule) ?? NAV_MODULES[0],
    [activeModule]
  );

  const sidebarUser = authUser
    ? { name: authUser.name, track: authUser.track }
    : null;

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-[#0B0D11] text-[#ECEFF4] flex">
        <Sidebar
          activeModule={activeModule}
          onSelectModule={(id) => handleNavigateModule(id)}
          user={sidebarUser}
          mobileOpen={mobileNavOpen}
          onCloseMobile={() => setMobileNavOpen(false)}
          onOpenPreferences={() => setPreferencesOpen(true)}
        />

        <div className="flex-1 min-w-0 flex flex-col">
          <TopBar
            activeModule={activeModule}
            todayKey={todayKey}
            showNewObjective={authState === 'authenticated'}
            onOpenMobileNav={() => setMobileNavOpen(true)}
            onOpenNewObjective={() => {
              setEditingObjective(null);
              setObjectiveModalOpen(true);
            }}
          />

          <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 lg:py-8 max-w-[1440px] w-full mx-auto">
            {activeModule === 'command-center' ? (
              authState === 'checking' ? (
                <div className="py-16 text-center text-[13.5px] text-[#70798C]">
                  Loading workspace…
                </div>
              ) : authState === 'unauthenticated' ? (
                <AuthGate onAuthenticated={handleAuthenticated} />
              ) : (
                <CommandCenter
                  overview={overview}
                  loading={overviewLoading}
                  error={overviewError}
                  todayKey={todayKey}
                  preferences={preferences}
                  togglingObjectiveId={togglingObjectiveId}
                  onRetry={() => void fetchOverview()}
                  onToggleObjective={(obj) => void handleToggleObjective(obj)}
                  onSelectObjective={(id) => setDrawerEntity({ type: 'objective', id })}
                  onOpenNewObjective={() => {
                    setEditingObjective(null);
                    setObjectiveModalOpen(true);
                  }}
                  onNavigateModule={handleNavigateModule}
                />
              )
            ) : (
              <Suspense
                fallback={
                  <div className="py-16 text-center text-[13.5px] text-[#70798C]">
                    Loading module…
                  </div>
                }
              >
                {activeModule === 'mission-control' ? (
                  <MissionControl
                    todayKey={todayKey}
                    authState={authState}
                    user={authUser}
                    initialTab={mcInitialTab}
                    dataVersion={dataVersion}
                    onAuthenticated={handleAuthenticated}
                    onSessionExpired={handleSessionExpired}
                    onLogout={handleLogout}
                    onDataMutated={bumpDataVersion}
                  />
                ) : activeModule === 'skill-engine' ? (
                  <SkillEngine
                    authState={authState}
                    user={authUser}
                    dataVersion={dataVersion}
                    onAuthenticated={handleAuthenticated}
                    onSessionExpired={handleSessionExpired}
                    onCreateSkill={() => {
                      setEditingSkill(null);
                      setSkillModalOpen(true);
                    }}
                    onEditSkill={(skill) => {
                      setEditingSkill(skill);
                      setSkillModalOpen(true);
                    }}
                    onSelectSkill={(id) => setDrawerEntity({ type: 'skill', id })}
                    onSkillDeleted={() => {
                      if (drawerEntity?.type === 'skill') setDrawerEntity(null);
                      bumpDataVersion();
                    }}
                  />
                ) : activeModule === 'performance' ? (
                  <PerformanceIntelligence
                    authState={authState}
                    user={authUser}
                    todayKey={todayKey}
                    dataVersion={dataVersion}
                    onAuthenticated={handleAuthenticated}
                    onSessionExpired={handleSessionExpired}
                    onSelectEntity={setDrawerEntity}
                    onNavigateModule={handleNavigateModule}
                  />
                ) : activeModule === 'focus-studio' ? (
                  <FocusStudio
                    authState={authState}
                    user={authUser}
                    weeklyFocus={overview?.weeklyFocus ?? null}
                    dataVersion={dataVersion}
                    onAuthenticated={handleAuthenticated}
                    onSessionExpired={handleSessionExpired}
                    onSessionSaved={bumpDataVersion}
                  />
                ) : activeModule === 'achievements' ? (
                  <AchievementsPage
                    authState={authState}
                    user={authUser}
                    dataVersion={dataVersion}
                    onAuthenticated={handleAuthenticated}
                    onSessionExpired={handleSessionExpired}
                  />
                ) : activeModule === 'ai-planner' ? (
                  <StudyPlannerPage
                    authState={authState}
                    user={authUser}
                    todayKey={todayKey}
                    dataVersion={dataVersion}
                    onAuthenticated={handleAuthenticated}
                    onSessionExpired={handleSessionExpired}
                    onNavigateModule={handleNavigateModule}
                  />
                ) : (
                  <PhasePreview
                    module={activeModuleMeta}
                    overview={overview}
                    onBackToCommandCenter={() => setActiveModule('command-center')}
                  />
                )}
              </Suspense>
            )}
          </main>
        </div>

        {/* Shared PostgreSQL detail drawer for Command Center interactions */}
        <DetailDrawer
          selected={drawerEntity}
          refreshKey={drawerRefreshKey}
          onClose={() => setDrawerEntity(null)}
          onSelect={setDrawerEntity}
          onEditGoal={(g) => {
            setEditingGoal(g);
            setGoalModalOpen(true);
          }}
          onEditMission={(m) => {
            setEditingMission(m);
            setMissionModalOpen(true);
          }}
          onEditSkill={(s) => {
            setEditingSkill(s);
            setSkillModalOpen(true);
          }}
          onEditObjective={(o) => {
            setEditingObjective(o);
            setObjectiveModalOpen(true);
          }}
          onDataChanged={() => bumpDataVersion()}
          onSessionExpired={handleSessionExpired}
        />

        {/* Shared PostgreSQL CRUD modals triggered from Command Center / TopBar */}
        <ObjectiveModal
          open={objectiveModalOpen}
          editing={editingObjective}
          missions={refMissions}
          skills={refSkills}
          defaultDueDate={editingObjective ? undefined : todayKey}
          onClose={() => setObjectiveModalOpen(false)}
          onSaved={() => bumpDataVersion()}
        />
        <GoalModal
          open={goalModalOpen}
          editing={editingGoal}
          onClose={() => setGoalModalOpen(false)}
          onSaved={() => bumpDataVersion()}
        />
        <MissionModal
          open={missionModalOpen}
          editing={editingMission}
          goals={refGoals}
          onClose={() => setMissionModalOpen(false)}
          onSaved={() => bumpDataVersion()}
        />
        <SkillModal
          open={skillModalOpen}
          editing={editingSkill}
          onClose={() => setSkillModalOpen(false)}
          onSaved={() => bumpDataVersion()}
        />

        <PreferencesModal
          open={preferencesOpen}
          userName={authUser?.name ?? null}
          userEmail={authUser?.email ?? null}
          preferences={preferences}
          onClose={() => setPreferencesOpen(false)}
          onSave={handleSavePreferences}
        />
      </div>
    </MotionConfig>
  );
}

export default App;
