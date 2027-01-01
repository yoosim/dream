// 실제 데이터 베이스 속성 추가

import { NextResponse } from "next/server";

export async function POST() {
  const token = process.env.NOTION_TOKEN;
  const dataSourceId = process.env.NOTION_DATA_SOURCE_ID;

  if (!token || !dataSourceId) {
    return NextResponse.json(
      { success: false, message: "환경변수를 확인해 주세요." },
      { status: 500 }
    );
  }

  const properties = {
    "유형": {
      select: {
        options: [
          { name: "최종 목표", color: "purple" },
          { name: "핵심 목표", color: "blue" },
          { name: "세부 목표", color: "green" }
        ]
      }
    },
    "상위 목표": { rich_text: {} },
    "영역": { rich_text: {} },
    "완료": { checkbox: {} },
    "우선순위": {
      select: {
        options: [
          { name: "높음", color: "red" },
          { name: "보통", color: "yellow" },
          { name: "낮음", color: "gray" }
        ]
      }
    },
    "메모": { rich_text: {} },
    "완료일": { date: {} },
    "셀 번호": { number: { format: "number" } }
  };

  try {
    const response = await fetch(
      `https://api.notion.com/v1/data_sources/${dataSourceId}`,
      {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
          "Notion-Version": "2025-09-03",
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ properties }),
        cache: "no-store"
      }
    );

    const data = await response.json();

    if (!response.ok) {
      console.error("Notion schema error:", data);

      return NextResponse.json(
        {
          success: false,
          message: data.message || "속성 생성에 실패했습니다.",
          code: data.code
        },
        { status: response.status }
      );
    }

    return NextResponse.json({
      success: true,
      message: "만다라트 데이터베이스 속성 생성 완료!",
      properties: Object.keys(properties)
    });

  } catch (error) {
    console.error("Setup error:", error);

    return NextResponse.json(
      { success: false, message: "서버 오류가 발생했습니다." },
      { status: 500 }
    );
  }
}
