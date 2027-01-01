/* 노션과 실제 데이터 동기화 작업
81개 셀 각 데이ㅐ터베이스의 한 항목으로 저장
셀 번호로 기존 항목 찾아 수정
완료 여부와 함께 목표 저장
*/

import { NextResponse } from "next/server";

const TOKEN = process.env.NOTION_TOKEN;
const DATA_SOURCE_ID = process.env.NOTION_DATA_SOURCE_ID;
const VERSION = "2025-09-03";

async function notionRequest(
  path: string,
  options: RequestInit = {}
) {
  if (!TOKEN || !DATA_SOURCE_ID) {
    throw new Error("Notion 환경변수를 확인해 주세요.");
  }

  const response = await fetch(
    `https://api.notion.com/v1${path}`,
    {
      ...options,
      headers: {
        Authorization: `Bearer ${TOKEN}`,
        "Notion-Version": VERSION,
        "Content-Type": "application/json",
        ...options.headers,
      },
      cache: "no-store",
    }
  );

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.message || "Notion API 오류");
  }

  return data;
}

// Notion 목표 불러오기
export async function GET() {
  try {
    const data = await notionRequest(
      `/data_sources/${DATA_SOURCE_ID}/query`,
      {
        method: "POST",
        body: JSON.stringify({ page_size: 100 }),
      }
    );

    const goals = data.results.map((page: any) => {
      const props = page.properties;

      const readText = (name: string) =>
        props[name]?.rich_text
          ?.map((item: any) => item.plain_text)
          .join("") || "";

      const readSelect = (name: string) =>
        props[name]?.select?.name || "";

      return {
        pageId: page.id,
        index: (props["셀 번호"]?.number ?? 0) - 1,
        goal:
          props["목표명"]?.title
            ?.map((item: any) => item.plain_text)
            .join("") || "",
        type: readSelect("유형"),
        area: readSelect("영역"),
        completed: props["완료"]?.checkbox ?? false,
        priority: readSelect("우선순위"),
        memo: readText("메모"),
        completedAt: props["완료일"]?.date?.start || null,
        parentIds:
          props["상위 목표"]?.relation?.map(
            (item: any) => item.id
          ) || [],
        progress:
          props["진척률"]?.formula?.number ?? null,

        // 실행 목표 설정
        repeatFrequency: readSelect("반복 주기"),
        weeklyMethod: readSelect("주간 방식"),
        targetCount: props["목표 횟수"]?.number ?? 0,
        weekdays:
          props["실행 요일"]?.multi_select?.map(
            (item: any) => item.name
          ) || [],
        annualTargetCount:
          props["연간 목표 횟수"]?.number ?? 0,
      };
    }).filter(
      (item: any) => item.index >= 0 && item.index < 81
    );

    return NextResponse.json({
      success: true,
      goals,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, message: error.message },
      { status: 500 }
    );
  }
}

// 목표 생성 및 수정
export async function POST(request: Request) {
  try {
    const body = await request.json();

    const {
      index,
      goal,
      type,
      area,
      completed,
      priority,
      memo,
      completedAt,
      parentPageId,
    } = body;

    if (
      !Number.isInteger(index) ||
      index < 0 ||
      index >= 81 ||
      typeof goal !== "string"
    ) {
      return NextResponse.json(
        { success: false, message: "잘못된 목표 데이터입니다." },
        { status: 400 }
      );
    }

    const cellNumber = index + 1;

    // 셀 번호로 기존 목표 검색
    const existing = await notionRequest(
      `/data_sources/${DATA_SOURCE_ID}/query`,
      {
        method: "POST",
        body: JSON.stringify({
          filter: {
            property: "셀 번호",
            number: { equals: cellNumber },
          },
          page_size: 1,
        }),
      }
    );

    const properties: Record<string, any> = {
      "목표명": {
        title: [{ text: { content: goal || " " } }],
      },
      "셀 번호": {
        number: cellNumber,
      },
    };

    if (type !== undefined) {
      properties["유형"] = {
        select: type ? { name: type } : null,
      };
    }

    if (area !== undefined) {
      properties["영역"] = {
        select: area ? { name: area } : null,
      };
    }

    if (completed !== undefined) {
      properties["완료"] = { checkbox: completed };
    }

    if (priority !== undefined) {
      properties["우선순위"] = {
        select: priority ? { name: priority } : null,
      };
    }

    if (memo !== undefined) {
      properties["메모"] = {
        rich_text: memo
          ? [{ text: { content: memo } }]
          : [],
      };
    }

    if (completedAt !== undefined) {
      properties["완료일"] = {
        date: completedAt ? { start: completedAt } : null,
      };
    }

    if (parentPageId !== undefined) {
      properties["상위 목표"] = {
        relation: parentPageId
          ? [{ id: parentPageId }]
          : [],
      };
    }

    const pageId = existing.results[0]?.id;

    const saved = pageId
      ? await notionRequest(`/pages/${pageId}`, {
          method: "PATCH",
          body: JSON.stringify({ properties }),
        })
      : await notionRequest("/pages", {
          method: "POST",
          body: JSON.stringify({
            parent: {
              type: "data_source_id",
              data_source_id: DATA_SOURCE_ID,
            },
            properties,
          }),
        });

    return NextResponse.json({
      success: true,
      message: "Notion 저장 완료",
      pageId: saved.id,
      index,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, message: error.message },
      { status: 500 }
    );
  }
}
