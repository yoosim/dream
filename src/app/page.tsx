
"use client";

import ExecutionPanel from "@/app/components/ExecutionPanel";

import {
  useState,
  useRef,
  useEffect,
  useLayoutEffect,
  useCallback,
  useMemo,
} from "react";

const initialGoals = Array(81).fill("");

const CORE_GOAL_INDEXES = [
  30, 31, 32,
  39,     41,
  48, 49, 50,
];

const REAL_GOAL_INDEXES = Array.from(
  { length: 81 },
  (_, index) => index
).filter((index) => {
  return getLinkedSourceIndex(index) === null;
});

// 목표별 실행 설정 타입
type GoalExecutionSettings = {
  repeatFrequency: string;
  weeklyMethod: string;
  targetCount: number;
  weekdays: string[];
  annualTargetCount: number;
  priority: string;
};

function getLinkedSourceIndex(index: number): number | null {
  const row = Math.floor(index / 9);
  const col = index % 9;

  const groupRow = Math.floor(row / 3);
  const groupCol = Math.floor(col / 3);

  if (groupRow === 1 && groupCol === 1) return null;
  if (row % 3 !== 1 || col % 3 !== 1) return null;

  const sourceRow = 3 + groupRow;
  const sourceCol = 3 + groupCol;

  return sourceRow * 9 + sourceCol;
}

// 세부 목표의 상위 핵심 목표 위치
function getParentCoreIndex(index: number): number {
  const row = Math.floor(index / 9);
  const col = index % 9;

  const groupRow = Math.floor(row / 3);
  const groupCol = Math.floor(col / 3);

  return (3 + groupRow) * 9 + (3 + groupCol);
}

// 목표 유형 구분
function getGoalType(index: number): string {
  if (index === 40) return "최종 목표";

  const row = Math.floor(index / 9);
  const col = index % 9;

  if (
    row >= 3 &&
    row <= 5 &&
    col >= 3 &&
    col <= 5
  ) {
    return "핵심 목표";
  }

  return "세부 목표";
}

// 우선순위별 가중치
function getPriorityWeight(priority: string): number {
  switch (priority) {
    case "높음":
      return 3;
    case "낮음":
      return 1;
    case "보통":
    default:
      return 2;
  }
}

// 우선순위 가중평균 계산
function calculateWeightedAverage(
  items: { progress: number; priority: string }[]
): number {
  if (items.length === 0) return 0;

  let weightedTotal = 0;
  let totalWeight = 0;

  items.forEach((item) => {
    const weight = getPriorityWeight(item.priority);

    weightedTotal += item.progress * weight;
    totalWeight += weight;
  });

  if (totalWeight === 0) return 0;

  return Math.round(weightedTotal / totalWeight);
}

export default function Home() {
  const [goals, setGoals] = useState<string[]>(initialGoals);

  const [completed, setCompleted] = useState<boolean[]>(
    Array(81).fill(false)
  );

  // 목표별 실행 설정
  const [goalSettings, setGoalSettings] = useState<
    Record<number, GoalExecutionSettings>
  >({});

  // 실행 기록에서 전달받는 목표별 진척률
  const [goalProgress, setGoalProgress] = useState<
    Record<number, number>
  >({});

  const handleProgressChange = useCallback(
    (nextProgress: Record<number, number>) => {
      setGoalProgress((previous) => {
        const previousKeys = Object.keys(previous);
        const nextKeys = Object.keys(nextProgress);

        if (previousKeys.length !== nextKeys.length) {
          return nextProgress;
        }

        const hasChanged = nextKeys.some(
          (key) => previous[Number(key)] !== nextProgress[Number(key)]
        );

        return hasChanged ? nextProgress : previous;
      });
    },
    []
  );

  const [loaded, setLoaded] = useState(false);
  const [saveStatus, setSaveStatus] = useState("Notion 연결 준비 중");

  const textareaRefs = useRef<(HTMLTextAreaElement | null)[]>([]);

  // Notion 페이지 ID를 셀 번호별로 보관
  const pageIdsRef = useRef<Record<number, string>>({});

  // 최신 상태를 저장 함수에서 참조
  const goalsRef = useRef(goals);
  const completedRef = useRef(completed);

  goalsRef.current = goals;
  completedRef.current = completed;

  // 셀별 자동 저장 타이머
  const timersRef = useRef<
    Record<number, ReturnType<typeof setTimeout>>
  >({});

  // 글자 크기와 세로 위치 자동 조절
  const fitTextarea = (element: HTMLTextAreaElement) => {
    const fixedHeight = element.clientHeight;

    if (!fixedHeight) return;

    const baseFontSize = Math.min(
      12,
      Math.max(6, element.clientWidth * 0.16)
    );

    const minFontSize = 5.5;
    const lineHeight = 1.15;

    element.style.paddingTop = "0px";
    element.style.paddingBottom = "0px";
    element.style.height = "auto";
    element.style.overflow = "hidden";

    let selectedFontSize = baseFontSize;
    let contentHeight = 0;

    for (
      let fontSize = baseFontSize;
      fontSize >= minFontSize;
      fontSize -= 0.5
    ) {
      element.style.fontSize = `${fontSize}px`;
      element.style.lineHeight = String(lineHeight);

      const measuredHeight = element.scrollHeight;

      selectedFontSize = fontSize;
      contentHeight = measuredHeight;

      if (measuredHeight <= fixedHeight) break;
    }

    element.style.fontSize = `${selectedFontSize}px`;
    element.style.height = "100%";

    if (!element.value) {
      contentHeight = selectedFontSize * lineHeight;
    }

    const verticalPadding = Math.max(
      0,
      (fixedHeight - contentHeight) / 2
    );

    element.style.paddingTop = `${verticalPadding}px`;
  };

  useLayoutEffect(() => {
    textareaRefs.current.forEach((element) => {
      if (element) fitTextarea(element);
    });
  }, [goals]);

  useEffect(() => {
    const handleResize = () => {
      textareaRefs.current.forEach((element) => {
        if (element) fitTextarea(element);
      });
    };

    window.addEventListener("resize", handleResize);

    return () => {
      window.removeEventListener("resize", handleResize);
    };
  }, []);

  // Notion에 목표 하나 저장
  async function saveGoal(index: number): Promise<void> {
    if (getLinkedSourceIndex(index) !== null) return;

    const goal = goalsRef.current[index];
    const isCompleted = completedRef.current[index];
    const existingPageId = pageIdsRef.current[index];

    // 빈 셀은 불필요하게 Notion 페이지를 만들지 않음
    if (!goal.trim() && !existingPageId) return;

    // 현재 셀의 상위 목표 페이지 ID
    let parentPageId: string | null = null;

    if (index !== 40) {
      const parentIndex =
        getGoalType(index) === "핵심 목표"
          ? 40
          : getParentCoreIndex(index);

      parentPageId = pageIdsRef.current[parentIndex] || null;
    }

    try {
      setSaveStatus("저장 중...");

      const response = await fetch("/api/notion/goals", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          index,
          goal,
          type: getGoalType(index),
          completed: isCompleted,
          parentPageId,
        }),
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "저장에 실패했습니다.");
      }

      pageIdsRef.current[index] = data.pageId;

      setSaveStatus("Notion 저장 완료");

      // 최종 목표가 저장되면 핵심 목표들의 관계 연결
      if (index === 40) {
        for (const coreIndex of CORE_GOAL_INDEXES) {
          await saveGoal(coreIndex);
        }
      }

      // 핵심 목표가 저장되면 해당 영역의 세부 목표 연결
      if (CORE_GOAL_INDEXES.includes(index)) {
        const childIndexes: number[] = [];

        for (let i = 0; i < 81; i++) {
          if (getLinkedSourceIndex(i) !== null) continue;
          if (getGoalType(i) !== "세부 목표") continue;

          if (getParentCoreIndex(i) === index) {
            childIndexes.push(i);
          }
        }

        for (const childIndex of childIndexes) {
          await saveGoal(childIndex);
        }
      }
    } catch (error) {
      console.error("Notion 저장 오류:", error);

      setSaveStatus(
        error instanceof Error
          ? `저장 오류: ${error.message}`
          : "저장 오류"
      );
    }
  }

  // 자동 저장 예약
  function scheduleSave(index: number) {
    if (timersRef.current[index]) {
      clearTimeout(timersRef.current[index]);
    }

    timersRef.current[index] = setTimeout(() => {
      delete timersRef.current[index];
      void saveGoal(index);
    }, 700);
  }

  // Notion 데이터 최초 불러오기
  useEffect(() => {
    let cancelled = false;

    async function loadGoals() {
      try {
        setSaveStatus("Notion 데이터 불러오는 중...");

        const response = await fetch("/api/notion/goals", {
          cache: "no-store",
        });

        const data = await response.json();

        if (!response.ok || !data.success) {
          throw new Error(data.message || "데이터 불러오기 실패");
        }

        if (cancelled) return;

        const loadedGoals = [...initialGoals];
        const loadedCompleted = Array(81).fill(false);
        const loadedPageIds: Record<number, string> = {};

        const loadedGoalSettings: Record<
          number,
          GoalExecutionSettings
        > = {};

        data.goals.forEach((item: any) => {
          const index = item.index;

          if (
            index < 0 ||
            index >= 81 ||
            getLinkedSourceIndex(index) !== null
          ) {
            return;
          }

          loadedGoals[index] = item.goal;
          loadedCompleted[index] = item.completed;
          loadedPageIds[index] = item.pageId;

          // Notion에서 가져온 실행 설정 저장
          loadedGoalSettings[index] = {
            repeatFrequency: item.repeatFrequency ?? "",
            weeklyMethod: item.weeklyMethod ?? "",
            targetCount: item.targetCount ?? 0,
            weekdays: item.weekdays ?? [],
            annualTargetCount: item.annualTargetCount ?? 0,
            priority: item.priority ?? "보통",
          };
        });

        pageIdsRef.current = loadedPageIds;

        goalsRef.current = loadedGoals;
        completedRef.current = loadedCompleted;

        setGoals(loadedGoals);
        setCompleted(loadedCompleted);
        setGoalSettings(loadedGoalSettings);

        setLoaded(true);
        setSaveStatus("Notion 연결 완료");
      } catch (error) {
        console.error("Notion 불러오기 오류:", error);

        if (!cancelled) {
          setSaveStatus(
            error instanceof Error
              ? `불러오기 오류: ${error.message}`
              : "불러오기 오류"
          );
        }
      }
    }

    void loadGoals();

    return () => {
      cancelled = true;
    };
  }, []);

  // 컴포넌트 종료 시 저장 타이머 정리
  useEffect(() => {
    return () => {
      Object.values(timersRef.current).forEach(clearTimeout);
    };
  }, []);

  const updateGoal = (index: number, value: string) => {
    if (getLinkedSourceIndex(index) !== null) return;

    const updated = [...goalsRef.current];
    updated[index] = value;

    goalsRef.current = updated;
    setGoals(updated);

    if (loaded) scheduleSave(index);
  };

  const toggleComplete = (index: number) => {
    // 연동 셀을 누르면 원본 핵심 목표의 완료 상태 변경
    const targetIndex =
      getLinkedSourceIndex(index) ?? index;

    const updated = [...completedRef.current];
    updated[targetIndex] = !updated[targetIndex];

    completedRef.current = updated;
    setCompleted(updated);

    if (loaded) scheduleSave(targetIndex);
  };

  // 실제 목표 73개
  const realGoalIndexes = REAL_GOAL_INDEXES;

  const completedCount = realGoalIndexes.filter(
    (index) => completed[index]
  ).length;

  // 실행 관리에 전달할 실제 목표 목록
  const executionGoals = useMemo(() => {
    return realGoalIndexes
      .filter(
        (index) =>
          goals[index].trim() !== "" &&
          !!pageIdsRef.current[index]
      )
      .map((index) => {
        const settings = goalSettings[index];

        return {
          index,
          name: goals[index].trim(),
          pageId: pageIdsRef.current[index],
          type: getGoalType(index),

          repeatFrequency: settings?.repeatFrequency ?? "",
          weeklyMethod: settings?.weeklyMethod ?? "",
          targetCount: settings?.targetCount ?? 0,
          weekdays: settings?.weekdays ?? [],
          annualTargetCount: settings?.annualTargetCount ?? 0,
          priority: settings?.priority ?? "보통",
        };
      });
  }, [goals, goalSettings, loaded]);

  // 핵심 목표별 진척률 계산
  const coreProgressByIndex = useMemo(() => {
    const result: Record<number, number> = {};

    CORE_GOAL_INDEXES.forEach((coreIndex) => {
      const childIndexes = realGoalIndexes.filter(
        (index) =>
          getGoalType(index) === "세부 목표" &&
          getParentCoreIndex(index) === coreIndex &&
          goals[index].trim() !== ""
      );

      const childProgress = childIndexes.map((index) => ({
        progress: goalProgress[index] ?? 0,
        priority: goalSettings[index]?.priority ?? "보통",
      }));

      result[coreIndex] = calculateWeightedAverage(childProgress);
    });

    return result;
  }, [goals, goalProgress, goalSettings]);

  // 최종 목표 진척률 계산
  const finalProgress = useMemo(() => {
    const populatedCoreIndexes = CORE_GOAL_INDEXES.filter(
      (index) => goals[index].trim() !== ""
    );

    const coreProgress = populatedCoreIndexes.map((index) => ({
      progress: coreProgressByIndex[index] ?? 0,
      priority: goalSettings[index]?.priority ?? "보통",
    }));

    return calculateWeightedAverage(coreProgress);
  }, [goals, coreProgressByIndex, goalSettings]);

  // 목표 진척률 100% 도달 시 완료 자동 체크
  useEffect(() => {
    if (!loaded) return;

    const indexesToComplete: number[] = [];

    // 세부 목표 자동 완료
    realGoalIndexes.forEach((index) => {
      if (getGoalType(index) !== "세부 목표") return;
      if (!goals[index].trim()) return;
      if (!pageIdsRef.current[index]) return;
      if ((goalProgress[index] ?? 0) < 100) return;

      indexesToComplete.push(index);
    });

    // 핵심 목표 자동 완료
    CORE_GOAL_INDEXES.forEach((index) => {
      if (!goals[index].trim()) return;
      if (!pageIdsRef.current[index]) return;
      if ((coreProgressByIndex[index] ?? 0) < 100) return;

      indexesToComplete.push(index);
    });

    // 최종 목표 자동 완료
    if (
      goals[40].trim() &&
      pageIdsRef.current[40] &&
      finalProgress >= 100
    ) {
      indexesToComplete.push(40);
    }

    const updated = [...completedRef.current];
    const newlyCompleted: number[] = [];

    indexesToComplete.forEach((index) => {
      if (!updated[index]) {
        updated[index] = true;
        newlyCompleted.push(index);
      }
    });

    if (newlyCompleted.length === 0) return;

    completedRef.current = updated;
    setCompleted(updated);

    newlyCompleted.forEach((index) => {
      scheduleSave(index);
    });
  }, [
    loaded,
    goals,
    goalProgress,
    goalSettings,
    coreProgressByIndex,
    finalProgress,
  ]);

  return (
    <main className="min-h-screen w-full bg-slate-100 text-slate-800">
      {/* 전체 화면 고정 너비 컨테이너 */}
      <div className="mx-auto min-h-screen w-full max-w-[390px] bg-white px-3 py-6 shadow-sm">

        <header className="mb-8">
          <p className="mb-2 text-xs font-semibold tracking-[0.25em] text-sky-400">
            PLAN YOUR YEAR
          </p>

          <h1 className="text-3xl font-bold tracking-tight">
            2027 MANDALART
          </h1>

          <p className="mt-2 text-sm text-slate-400">
            작은 목표를 모아 큰 꿈을 완성하는 한 해
          </p>
        </header>

        {/* 1. 전체 달성률 */}
        <section className="mb-6 rounded-xl border border-slate-200 p-4">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-sm font-medium text-slate-500">
              전체 달성률
            </span>

            <span className="text-xl font-bold text-sky-500">
              {finalProgress}%
            </span>
          </div>

          <div className="h-2 overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-sky-300 transition-all"
              style={{ width: `${finalProgress}%` }}
            />
          </div>

          <p className="mt-2 text-xs text-slate-400">
            {completedCount} / 73개 목표 완료
          </p>
        </section>

        {/* 2. 실행 관리 */}
        <ExecutionPanel
          goals={executionGoals}
          onProgressChange={handleProgressChange}
        />

        {/* 3. 전체 목표 보드 */}
        <section className="mt-8">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-semibold">
              전체 목표 보드
            </h2>

            <span className="text-xs text-slate-400">
              9 × 9 MANDALART
            </span>
          </div>

          <div className="grid grid-cols-9 gap-0 overflow-hidden rounded-lg border-2 border-slate-400">
            {goals.map((goal, index) => {
              const row = Math.floor(index / 9);
              const col = index % 9;

              const isCenter = index === 40;
              const sourceIndex = getLinkedSourceIndex(index);
              const isLinked = sourceIndex !== null;

              const displayGoal = isLinked
                ? goals[sourceIndex]
                : goal;

              const isDone = isLinked
                ? completed[sourceIndex]
                : completed[index];

              const isGroupRight = col === 2 || col === 5;
              const isGroupBottom = row === 2 || row === 5;

              return (
                <div
                  key={index}
                  className={`relative flex aspect-square min-w-0 flex-col items-center justify-center border-r border-b border-slate-200 p-0.5
                    ${isGroupRight ? "border-r-2 border-r-slate-500" : ""}
                    ${isGroupBottom ? "border-b-2 border-b-slate-500" : ""}
                    ${
                      isCenter
                        ? "bg-sky-100"
                        : isDone
                        ? "bg-sky-50"
                        : isLinked
                        ? "bg-sky-50"
                        : "bg-white"
                    }
                  `}
                >
                  <textarea
                    ref={(element) => {
                      textareaRefs.current[index] = element;
                    }}
                    value={displayGoal}
                    onChange={(e) =>
                      updateGoal(index, e.target.value)
                    }
                    readOnly={isLinked}
                    placeholder={
                      isCenter
                        ? "최종 목표"
                        : isLinked
                        ? "핵심 목표 자동 연동"
                        : ""
                    }
                    aria-label={`목표 ${index + 1}`}
                    rows={1}
                    className={`h-full w-full resize-none overflow-hidden bg-transparent text-center font-medium text-slate-700 outline-none placeholder:text-slate-300 ${
                      isLinked
                        ? "font-semibold text-sky-700"
                        : ""
                    }`}
                    style={{
                      boxSizing: "border-box",
                      paddingLeft: 0,
                      paddingRight: 0,
                      paddingBottom: 0,
                      textAlign: "center",
                      overflow: "hidden",
                      overflowWrap: "anywhere",
                      wordBreak: "break-word",
                    }}
                  />

                  <button
                    onClick={() => toggleComplete(index)}
                    aria-label="완료 상태 변경"
                    className={`absolute bottom-0.5 right-0.5 h-2.5 w-2.5 rounded-full border ${
                      isDone
                        ? "border-sky-400 bg-sky-400"
                        : "border-slate-300 bg-white"
                    }`}
                  />
                </div>
              );
            })}
          </div>
        </section>

        {/* Notion 저장 상태 */}
        <div className="mt-5 flex items-center justify-center gap-2">
          <span
            className={`h-2 w-2 rounded-full ${
              saveStatus.includes("오류")
                ? "bg-red-400"
                : saveStatus.includes("중...")
                ? "bg-amber-400"
                : "bg-emerald-400"
            }`}
          />

          <p className="text-xs text-slate-400">
            {saveStatus}
          </p>
        </div>

        <p className="mt-4 text-center text-xs leading-relaxed text-slate-400">
          중앙의 핵심 목표를 입력하면 주변 8개 영역의 가운데 칸에 자동으로 연결됩니다.
        </p>

      </div>
    </main>
  );
}
