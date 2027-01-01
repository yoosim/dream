
import { NextRequest, NextResponse } from "next/server";

const NOTION_VERSION = "2025-09-03";

function getHeaders() {
  return {
    Authorization: `Bearer ${process.env.NOTION_TOKEN}`,
    "Notion-Version": NOTION_VERSION,
    "Content-Type": "application/json",
  };
}

function getDataSourceId() {
  return process.env.NOTION_EXECUTION_DATA_SOURCE_ID;
}

// Notion 조회 응답 타입
type NotionQueryResponse = {
  results: any[];
  has_more: boolean;
  next_cursor: string | null;
  [key: string]: any;
};

function getErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

// ========================================
// GET: 실행 기록 전체 조회
// ========================================
export async function GET() {
  try {
    const dataSourceId = getDataSourceId();

    if (!process.env.NOTION_TOKEN || !dataSourceId) {
      return NextResponse.json(
        { success: false, message: "환경변수를 확인해 주세요." },
        { status: 500 }
      );
    }

    let allResults: any[] = [];
    let hasMore = true;
    let nextCursor: string | null = null;

    // Notion 페이지네이션으로 전체 기록 조회
    while (hasMore) {
      const response: Response = await fetch(
        `https://api.notion.com/v1/data_sources/${dataSourceId}/query`,
        {
          method: "POST",
          headers: getHeaders(),
          body: JSON.stringify({
            page_size: 100,
            sorts: [
              {
                property: "시작 일시",
                direction: "descending",
              },
            ],
            ...(nextCursor
              ? { start_cursor: nextCursor }
              : {}),
          }),
          cache: "no-store",
        }
      );

      const data: NotionQueryResponse =
        await response.json();

      if (!response.ok) {
        return NextResponse.json(
          { success: false, error: data },
          { status: response.status }
        );
      }

      allResults.push(...(data.results || []));

      hasMore = data.has_more;
      nextCursor = data.next_cursor ?? null;
    }

    // 전체 기록 데이터 변환
    const records = allResults.map((page: any) => {
      const p = page.properties;

      return {
        pageId: page.id,
        name: p["기록명"]?.title?.[0]?.plain_text || "",
        goalIds:
          p["연결 목표"]?.relation?.map(
            (item: any) => item.id
          ) || [],
        startAt: p["시작 일시"]?.date?.start || null,
        endAt: p["종료 일시"]?.date?.start || null,
        completed: p["완료"]?.checkbox || false,
        count: p["실행 횟수"]?.number ?? 1,
        duration: p["소요 시간(분)"]?.number ?? 0,
        memo: p["메모"]?.rich_text?.[0]?.plain_text || "",
      };
    });

    return NextResponse.json({
      success: true,
      total: records.length,
      records,
      hasMore: false,
    });
  } catch (error: unknown) {
    return NextResponse.json(
      {
        success: false,
        message: getErrorMessage(error, "조회 오류"),
      },
      { status: 500 }
    );
  }
}

// ========================================
// POST: 실행 시작
// ========================================
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    const {
      goalPageId,
      name,
      count = 1,
      memo = "",
    } = body;

    if (!goalPageId || !name) {
      return NextResponse.json(
        {
          success: false,
          message: "목표 ID와 기록명이 필요합니다.",
        },
        { status: 400 }
      );
    }

    const dataSourceId = getDataSourceId();

    if (!process.env.NOTION_TOKEN || !dataSourceId) {
      return NextResponse.json(
        { success: false, message: "환경변수를 확인해 주세요." },
        { status: 500 }
      );
    }

    const startAt = new Date().toISOString();

    const response: Response = await fetch(
      "https://api.notion.com/v1/pages",
      {
        method: "POST",
        headers: getHeaders(),
        body: JSON.stringify({
          parent: {
            type: "data_source_id",
            data_source_id: dataSourceId,
          },
          properties: {
            기록명: {
              title: [
                {
                  text: { content: name },
                },
              ],
            },
            "연결 목표": {
              relation: [{ id: goalPageId }],
            },
            "시작 일시": {
              date: { start: startAt },
            },
            완료: {
              checkbox: false,
            },
            "실행 횟수": {
              number: count,
            },
            "소요 시간(분)": {
              number: 0,
            },
            메모: {
              rich_text: memo
                ? [{ text: { content: memo } }]
                : [],
            },
          },
        }),
        cache: "no-store",
      }
    );

    const data: any = await response.json();

    if (!response.ok) {
      return NextResponse.json(
        { success: false, error: data },
        { status: response.status }
      );
    }

    return NextResponse.json({
      success: true,
      message: "실행이 시작되었습니다.",
      pageId: data.id,
      startAt,
    });
  } catch (error: unknown) {
    return NextResponse.json(
      {
        success: false,
        message: getErrorMessage(error, "생성 오류"),
      },
      { status: 500 }
    );
  }
}

// ========================================
// PATCH: 실행 완료
// ========================================
export async function PATCH(request: NextRequest) {
  try {
    const body = await request.json();
    const { pageId } = body;

    if (!pageId) {
      return NextResponse.json(
        {
          success: false,
          message: "기록 ID가 필요합니다.",
        },
        { status: 400 }
      );
    }

    const pageResponse: Response = await fetch(
      `https://api.notion.com/v1/pages/${pageId}`,
      {
        headers: getHeaders(),
        cache: "no-store",
      }
    );

    const page: any = await pageResponse.json();

    if (!pageResponse.ok) {
      return NextResponse.json(
        { success: false, error: page },
        { status: pageResponse.status }
      );
    }

    const startAt =
      page.properties?.["시작 일시"]?.date?.start;

    if (!startAt) {
      return NextResponse.json(
        {
          success: false,
          message: "시작 시각을 찾을 수 없습니다.",
        },
        { status: 400 }
      );
    }

    if (page.properties?.["완료"]?.checkbox) {
      return NextResponse.json(
        {
          success: false,
          message: "이미 완료된 기록입니다.",
        },
        { status: 409 }
      );
    }

    const endAt = new Date().toISOString();

    const duration = Math.max(
      0,
      Math.floor(
        (new Date(endAt).getTime() -
          new Date(startAt).getTime()) /
          60000
      )
    );

    const updateResponse: Response = await fetch(
      `https://api.notion.com/v1/pages/${pageId}`,
      {
        method: "PATCH",
        headers: getHeaders(),
        body: JSON.stringify({
          properties: {
            "종료 일시": {
              date: { start: endAt },
            },
            완료: {
              checkbox: true,
            },
            "소요 시간(분)": {
              number: duration,
            },
          },
        }),
        cache: "no-store",
      }
    );

    const updated: any = await updateResponse.json();

    if (!updateResponse.ok) {
      return NextResponse.json(
        { success: false, error: updated },
        { status: updateResponse.status }
      );
    }

    return NextResponse.json({
      success: true,
      message: "실행이 완료되었습니다.",
      pageId,
      startAt,
      endAt,
      duration,
    });
  } catch (error: unknown) {
    return NextResponse.json(
      {
        success: false,
        message: getErrorMessage(error, "완료 처리 오류"),
      },
      { status: 500 }
    );
  }
}
