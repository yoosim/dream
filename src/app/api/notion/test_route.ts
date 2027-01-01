// NOTION API 연결 테스트 파일 

import { NextResponse } from "next/server";

export async function GET() {
  const token = process.env.NOTION_TOKEN;
  const databaseId = process.env.NOTION_DATABASE_ID;

  if (!token || !databaseId) {
    return NextResponse.json(
      { success: false, message: "환경변수가 설정되지 않았습니다." },
      { status: 500 }
    );
  }

  try {
    const response = await fetch(
      `https://api.notion.com/v1/databases/${databaseId}`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
          "Notion-Version": "2025-09-03",
        },
        cache: "no-store",
      }
    );

    const data = await response.json();

    if (!response.ok) {
      return NextResponse.json(
        {
          success: false,
          message: data.message || "Notion API 연결 실패",
          code: data.code,
        },
        { status: response.status }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Notion 연결 성공!",
      databaseId: data.id,
      title: data.title?.[0]?.plain_text || "2027 MANDALART",
      dataSources: data.data_sources?.map(
        (source: { id: string; name: string }) => ({
          id: source.id,
          name: source.name,
        })
      ) || [],
    });
  } catch (error) {
    console.error("Notion API Error:", error);

    return NextResponse.json(
      { success: false, message: "서버 연결 오류가 발생했습니다." },
      { status: 500 }
    );
  }
}
