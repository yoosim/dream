// 새로운 데이터 베이스 (2027 실행) 연결 테스트

import { NextResponse } from "next/server";

export async function GET() {
  try {
    const token = process.env.NOTION_TOKEN;
    const dataSourceId = process.env.NOTION_EXECUTION_DATA_SOURCE_ID;

    if (!token || !dataSourceId) {
      return NextResponse.json(
        {
          success: false,
          message: "Notion 환경변수가 설정되지 않았습니다.",
        },
        { status: 500 }
      );
    }

    const response = await fetch(
      `https://api.notion.com/v1/data_sources/${dataSourceId}`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
          "Notion-Version": "2025-09-03",
          "Content-Type": "application/json",
        },
        cache: "no-store",
      }
    );

    const data = await response.json();

    if (!response.ok) {
      return NextResponse.json(
        {
          success: false,
          message: "Notion 데이터 소스 조회 실패",
          error: data,
        },
        { status: response.status }
      );
    }

    return NextResponse.json({
      success: true,
      message: "2027 실행 기록 데이터베이스 연결 성공!",
      dataSourceId: data.id,
      properties: Object.entries(data.properties || {}).map(
        ([name, property]: [string, any]) => ({
          name,
          type: property.type,
        })
      ),
    });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        message: "서버 오류가 발생했습니다.",
        error:
          error instanceof Error ? error.message : "알 수 없는 오류",
      },
      { status: 500 }
    );
  }
}
