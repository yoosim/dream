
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

  try {
    const response = await fetch(
      `https://api.notion.com/v1/data_sources/${dataSourceId}`,
      {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
          "Notion-Version": "2025-09-03",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          properties: {
            "상위 목표": {
              relation: {
                data_source_id: dataSourceId,
                dual_property: {
                  synced_property_name: "하위 목표",
                },
              },
            },
          },
        }),
        cache: "no-store",
      }
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "관계 속성 변경 실패");
    }

    return NextResponse.json({
      success: true,
      message: "양방향 관계 설정 완료",
      relation: data.properties["상위 목표"]?.relation,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, message: error.message },
      { status: 500 }
    );
  }
}
