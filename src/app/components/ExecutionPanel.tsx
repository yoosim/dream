
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type GoalOption = {
  index: number;
  name: string;
  pageId: string;
  type: string;
  repeatFrequency: string;
  weeklyMethod: string;
  targetCount: number;
  weekdays: string[];
  annualTargetCount: number;
  priority: string;
};

type ExecutionRecord = {
  pageId: string;
  name: string;
  goalIds: string[];
  startAt: string;
  endAt: string | null;
  completed: boolean;
  count: number;
  duration: number;
  memo: string;
};

type Props = {
  goals: GoalOption[];
  onProgressChange: (progress: Record<number, number>) => void;
};

const TARGET_YEAR = 2027;

const WEEKDAY_MAP: Record<string, number> = {
  일요일: 0,
  월요일: 1,
  화요일: 2,
  수요일: 3,
  목요일: 4,
  금요일: 5,
  토요일: 6,
};

function formatElapsed(seconds: number) {
  const safeSeconds = Math.max(0, seconds);
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const secs = safeSeconds % 60;

  return [hours, minutes, secs]
    .map((value) => String(value).padStart(2, "0"))
    .join(":");
}

function formatDate(value: string) {
  return new Date(value).toLocaleString("ko-KR", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getLocalDateKey(value: string) {
  const date = new Date(value);

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function getDateKeyFromDate(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function countWeekdaysInYear(weekdays: string[]) {
  const selectedDays = new Set(
    weekdays
      .map((day) => WEEKDAY_MAP[day])
      .filter((day) => day !== undefined)
  );

  let count = 0;

  for (
    let date = new Date(TARGET_YEAR, 0, 1);
    date.getFullYear() === TARGET_YEAR;
    date.setDate(date.getDate() + 1)
  ) {
    if (selectedDays.has(date.getDay())) {
      count++;
    }
  }

  return count;
}

function getMondayWeekKey(dateKey: string) {
  const [year, month, day] = dateKey.split("-").map(Number);

  const date = new Date(year, month - 1, day);
  const dayOfWeek = date.getDay();

  const diff = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;

  date.setDate(date.getDate() + diff);

  return getDateKeyFromDate(date);
}

function calculateMixedAnnualTarget(
  targetCount: number,
  weekdays: string[]
) {
  const selectedDays = new Set(
    weekdays
      .map((day) => WEEKDAY_MAP[day])
      .filter((day) => day !== undefined)
  );

  if (selectedDays.size === 0 || targetCount <= 0) {
    return 0;
  }

  const weeks = new Map<string, number>();

  for (
    let date = new Date(TARGET_YEAR, 0, 1);
    date.getFullYear() === TARGET_YEAR;
    date.setDate(date.getDate() + 1)
  ) {
    if (!selectedDays.has(date.getDay())) continue;

    const key = getMondayWeekKey(getDateKeyFromDate(date));

    weeks.set(key, (weeks.get(key) || 0) + 1);
  }

  let total = 0;

  weeks.forEach((days) => {
    total += Math.min(days, targetCount);
  });

  return total;
}

function getAnnualTarget(goal: GoalOption) {
  const target = Math.max(0, goal.targetCount || 0);

  switch (goal.repeatFrequency) {
    case "매일":
      return 365;

    case "매주":
      if (goal.weeklyMethod === "요일 지정") {
        return countWeekdaysInYear(goal.weekdays || []);
      }

      if (goal.weeklyMethod === "혼합") {
        return calculateMixedAnnualTarget(
          target,
          goal.weekdays || []
        );
      }

      return target * 52;

    case "매월":
      return target * 12;

    case "비정기":
    case "비주기적":
      return goal.annualTargetCount || target;

    default:
      return 0;
  }
}

function calculateRecognizedCount(
  records: ExecutionRecord[],
  goal: GoalOption
) {
  // 완료된 기록 중 2027년 기록만 사용
  // 같은 날짜에 여러 번 실행해도 하루 1회로 인정
  const dateKeys = Array.from(
    new Set(
      records
        .filter((record) => record.completed)
        .filter(
          (record) =>
            new Date(record.startAt).getFullYear() === TARGET_YEAR
        )
        .map((record) => getLocalDateKey(record.startAt))
    )
  ).sort();

  const target = Math.max(0, goal.targetCount || 0);

  // 매일: 날짜별 1회 인정
  if (goal.repeatFrequency === "매일") {
    return dateKeys.length;
  }

  // 매주
  if (goal.repeatFrequency === "매주") {
    const selectedDays = new Set(
      (goal.weekdays || [])
        .map((day) => WEEKDAY_MAP[day])
        .filter((day) => day !== undefined)
    );

    const weeklyGroups = new Map<string, string[]>();

    dateKeys.forEach((dateKey) => {
      const [year, month, day] = dateKey.split("-").map(Number);
      const date = new Date(year, month - 1, day);

      if (
        goal.weeklyMethod === "요일 지정" ||
        goal.weeklyMethod === "혼합"
      ) {
        if (!selectedDays.has(date.getDay())) return;
      }

      const weekKey = getMondayWeekKey(dateKey);
      const dates = weeklyGroups.get(weekKey) || [];

      dates.push(dateKey);
      weeklyGroups.set(weekKey, dates);
    });

    let count = 0;

    weeklyGroups.forEach((dates) => {
      if (goal.weeklyMethod === "요일 지정") {
        count += dates.length;
      } else {
        count += Math.min(dates.length, target);
      }
    });

    return count;
  }

  // 매월: 월별 목표 횟수까지만 인정
  if (goal.repeatFrequency === "매월") {
    const monthlyGroups = new Map<string, Set<string>>();

    dateKeys.forEach((dateKey) => {
      const monthKey = dateKey.slice(0, 7);

      if (!monthlyGroups.has(monthKey)) {
        monthlyGroups.set(monthKey, new Set());
      }

      monthlyGroups.get(monthKey)!.add(dateKey);
    });

    let count = 0;

    monthlyGroups.forEach((dates) => {
      count += Math.min(dates.size, target);
    });

    return count;
  }

  // 비정기: 연간 목표 횟수까지만 인정
  if (
    goal.repeatFrequency === "비정기" ||
    goal.repeatFrequency === "비주기적"
  ) {
    return Math.min(dateKeys.length, getAnnualTarget(goal));
  }

  return 0;
}

export default function ExecutionPanel({
  goals,
  onProgressChange,
}: Props) {
  const [selectedPageId, setSelectedPageId] = useState("");
  const [records, setRecords] = useState<ExecutionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [now, setNow] = useState(0);

  useEffect(() => {
    setNow(Date.now());
  }, []);

  const selectedGoal = goals.find(
    (goal) => goal.pageId === selectedPageId
  );

  useEffect(() => {
    if (goals.length === 0) return;

    const exists = goals.some(
      (goal) => goal.pageId === selectedPageId
    );

    if (!exists) {
      setSelectedPageId(goals[0].pageId);
    }
  }, [goals, selectedPageId]);

  // Notion 전체 실행 기록 다시 불러오기
  const loadRecords = useCallback(async () => {
    try {
      const response = await fetch("/api/notion/executions", {
        cache: "no-store",
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || "실행 기록을 불러오지 못했습니다."
        );
      }

      setRecords(data.records || []);
      setError("");
      return true;
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "실행 기록을 불러오지 못했습니다."
      );
      return false;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRecords();
  }, [loadRecords]);

  // 수동 새로고침
  const handleRefresh = async () => {
    if (refreshing || busy) return;

    setRefreshing(true);
    await loadRecords();
    setRefreshing(false);
  };

  // 모든 목표의 연간 진척률 계산 후 page.tsx로 전달
  useEffect(() => {
    const nextProgress: Record<number, number> = {};

    goals.forEach((goal) => {
      const goalCompletedRecords = records.filter(
        (record) =>
          record.goalIds.includes(goal.pageId) &&
          record.completed
      );

      const annualTarget = getAnnualTarget(goal);

      const recognizedCount = calculateRecognizedCount(
        goalCompletedRecords,
        goal
      );

      const progress =
        annualTarget > 0
          ? Math.min(
              100,
              Math.round(
                (recognizedCount / annualTarget) * 100
              )
            )
          : 0;

      nextProgress[goal.index] = progress;
    });

    onProgressChange(nextProgress);
  }, [goals, records, onProgressChange]);

  const goalRecords = useMemo(() => {
    if (!selectedPageId) return [];

    return records
      .filter((record) =>
        record.goalIds.includes(selectedPageId)
      )
      .sort(
        (a, b) =>
          new Date(b.startAt).getTime() -
          new Date(a.startAt).getTime()
      );
  }, [records, selectedPageId]);

  const activeRecord = goalRecords.find(
    (record) => !record.completed
  );

  const completedRecords = goalRecords.filter(
    (record) => record.completed
  );

  // 실제 실행 횟수 합계
  const totalCount = completedRecords.reduce(
    (sum, record) => sum + (record.count || 1),
    0
  );

  // 누적 소요 시간
  const totalDuration = completedRecords.reduce(
    (sum, record) => sum + (record.duration || 0),
    0
  );

  const todayKey = now
    ? getDateKeyFromDate(new Date(now))
    : "";

  // 오늘 실제 실행 횟수
  const todayCount = completedRecords
    .filter(
      (record) => getLocalDateKey(record.startAt) === todayKey
    )
    .reduce(
      (sum, record) => sum + (record.count || 1),
      0
    );

  // 선택한 목표의 연간 목표 횟수
  const annualTarget = selectedGoal
    ? getAnnualTarget(selectedGoal)
    : 0;

  // 달성 인정 횟수
  const recognizedCount = selectedGoal
    ? calculateRecognizedCount(completedRecords, selectedGoal)
    : 0;

  // 선택한 목표의 연간 달성률
  const annualProgress =
    annualTarget > 0
      ? Math.min(
          100,
          Math.round((recognizedCount / annualTarget) * 100)
        )
      : 0;

  // 실행 중일 때 타이머 갱신
  useEffect(() => {
    if (!activeRecord) return;

    const timer = window.setInterval(() => {
      setNow(Date.now());
    }, 1000);

    return () => window.clearInterval(timer);
  }, [activeRecord?.pageId, activeRecord?.startAt]);

  const elapsedSeconds = activeRecord
    ? Math.floor(
        (now - new Date(activeRecord.startAt).getTime()) / 1000
      )
    : 0;

  // 실행 시작
  const handleStart = async () => {
    if (!selectedGoal || activeRecord) return;

    setBusy(true);
    setError("");

    try {
      const response = await fetch("/api/notion/executions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          goalPageId: selectedGoal.pageId,
          name: selectedGoal.name,
          count: 1,
          memo: "",
        }),
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || "실행 시작에 실패했습니다."
        );
      }

      await loadRecords();
      setNow(Date.now());
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "실행 시작에 실패했습니다."
      );
    } finally {
      setBusy(false);
    }
  };

  // 실행 완료
  const handleComplete = async () => {
    if (!activeRecord) return;

    setBusy(true);
    setError("");

    try {
      const response = await fetch("/api/notion/executions", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          pageId: activeRecord.pageId,
        }),
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || "실행 완료 처리에 실패했습니다."
        );
      }

      await loadRecords();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "실행 완료 처리에 실패했습니다."
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 sm:p-7">
      <div className="mb-6">
        <p className="text-xs font-semibold tracking-[0.2em] text-sky-500">
          DAILY ACTION
        </p>

        <h2 className="mt-1 text-xl font-bold text-slate-800">
          실행 관리
        </h2>

        <p className="mt-2 text-sm text-slate-400">
          목표별 실행 기록과 연간 달성률을 관리합니다.
        </p>
      </div>

      {/* 목표 선택 */}
      <div className="mb-5">
        <label className="mb-2 block text-sm font-medium text-slate-600">
          실행할 목표
        </label>

        <select
          value={selectedPageId}
          onChange={(e) => setSelectedPageId(e.target.value)}
          disabled={goals.length === 0 || !!activeRecord || busy}
          className="w-full rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm outline-none focus:border-sky-400 disabled:bg-slate-50"
        >
          {goals.length === 0 && (
            <option value="">
              저장된 목표가 없습니다.
            </option>
          )}

          {goals.map((goal) => (
            <option key={goal.pageId} value={goal.pageId}>
              {goal.name}
            </option>
          ))}
        </select>
      </div>

      {/* 현재 실행 상태 */}
      <div className="rounded-xl bg-slate-50 p-5 text-center">
        <p className="text-sm font-medium text-slate-500">
          {activeRecord ? "현재 실행 중" : "실행 대기"}
        </p>

        <p className="mt-3 text-3xl font-bold tabular-nums tracking-wider text-slate-800 sm:text-4xl">
          {activeRecord
            ? formatElapsed(elapsedSeconds)
            : "00:00:00"}
        </p>

        <p className="mt-2 text-xs text-slate-400">
          {activeRecord
            ? `시작 ${formatDate(activeRecord.startAt)}`
            : "시작 버튼을 누르면 시간이 측정됩니다."}
        </p>
      </div>

      {/* 실행 버튼 */}
      <div className="mt-3 flex justify-center gap-2">
        <button
          onClick={handleStart}
          disabled={
            busy ||
            loading ||
            !selectedGoal ||
            !!activeRecord
          }
          className="rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-white transition hover:bg-sky-600 disabled:cursor-not-allowed disabled:bg-slate-200"
        >
          {busy && !activeRecord ? "처리 중..." : "▶ 실행 시작"}
        </button>

        <button
          onClick={handleComplete}
          disabled={busy || !activeRecord}
          className="rounded-lg bg-slate-800 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:bg-slate-200"
        >
          ■ 실행 완료
        </button>
      </div>

      {error && (
        <p className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-600">
          {error}
        </p>
      )}

      {/* 연간 달성률 */}
      <div className="mt-7 rounded-xl border border-sky-100 bg-sky-50/40 p-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-700">
            2027 연간 목표 달성률
          </h3>

          <span className="text-xl font-bold text-sky-600">
            {annualProgress}%
          </span>
        </div>

        <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-200">
          <div
            className="h-full rounded-full bg-sky-400 transition-all"
            style={{ width: `${annualProgress}%` }}
          />
        </div>

        <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
          <span>달성 인정 {recognizedCount}회</span>

          <span>
            {annualTarget > 0
              ? `연간 목표 ${annualTarget}회`
              : "반복 목표 설정 필요"}
          </span>
        </div>

        {selectedGoal && (
          <p className="mt-2 text-xs text-slate-400">
            {selectedGoal.repeatFrequency || "반복 주기 미설정"}
            {selectedGoal.repeatFrequency === "매주" &&
              selectedGoal.weeklyMethod &&
              ` · ${selectedGoal.weeklyMethod}`}
          </p>
        )}
      </div>

      {/* 누적 통계 */}
      <div className="mt-7">
        <h3 className="mb-3 text-sm font-semibold text-slate-700">
          목표 실행 통계
        </h3>

        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-lg border border-slate-100 p-3 text-center">
            <p className="text-xs text-slate-400">오늘 실행</p>
            <p className="mt-1 text-xl font-bold text-slate-800">
              {todayCount}
              <span className="ml-1 text-xs font-normal">회</span>
            </p>
          </div>

          <div className="rounded-lg border border-slate-100 p-3 text-center">
            <p className="text-xs text-slate-400">누적 실행</p>
            <p className="mt-1 text-xl font-bold text-slate-800">
              {totalCount}
              <span className="ml-1 text-xs font-normal">회</span>
            </p>
          </div>

          <div className="rounded-lg border border-slate-100 p-3 text-center">
            <p className="text-xs text-slate-400">누적 시간</p>
            <p className="mt-1 text-xl font-bold text-slate-800">
              {totalDuration}
              <span className="ml-1 text-xs font-normal">분</span>
            </p>
          </div>
        </div>
      </div>

      {/* 최근 기록 */}
      <div className="mt-7">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-700">
              최근 실행 기록
            </h3>

            <p className="mt-1 text-xs text-slate-400">
              전체 {goalRecords.length}개 중 최근 5개 표시
            </p>
          </div>

          <button
            onClick={handleRefresh}
            disabled={refreshing || loading || busy}
            className="flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span className={refreshing ? "animate-spin" : ""}>
              ↻
            </span>
            {refreshing ? "불러오는 중" : "새로고침"}
          </button>
        </div>

        {loading ? (
          <p className="py-5 text-center text-sm text-slate-400">
            기록을 불러오는 중...
          </p>
        ) : goalRecords.length === 0 ? (
          <p className="rounded-lg bg-slate-50 py-6 text-center text-sm text-slate-400">
            아직 실행 기록이 없습니다.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {goalRecords.slice(0, 5).map((record) => (
              <div
                key={record.pageId}
                className="flex items-center justify-between gap-3 py-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-700">
                    {formatDate(record.startAt)}
                  </p>

                  <p className="mt-1 text-xs text-slate-400">
                    {record.completed ? "완료" : "진행 중"}
                  </p>
                </div>

                <div className="shrink-0 text-right">
                  <p className="text-sm font-semibold text-slate-700">
                    {record.duration}분
                  </p>

                  <p className="text-xs text-slate-400">
                    {record.count || 1}회
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <p className="mt-5 text-xs leading-relaxed text-slate-400">
        실제 실행 기록은 모두 저장됩니다. 달성률과 통계는 전체 기록을
        기준으로 계산하며, 최근 실행 기록은 5개만 표시합니다.
      </p>
    </section>
  );
}
