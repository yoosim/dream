
import { NextResponse } from "next/server";

export async function GET() {
  try {
    const token = process.env.NOTION_TOKEN;
    const dataSourceId = process.env.NOTION_DATA_SOURCE_ID;

    if (!token || !dataSourceId) {
      throw new Error("Notion 환경변수를 확인해 주세요.");
    }

    const response = await fetch(
      `https://api.notion.com/v1/data_sources/${dataSourceId}`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          "Notion-Version": "2025-09-03",
        },
        cache: "no-store",
      }
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "Notion 속성 조회 실패");
    }

    const properties = Object.entries(data.properties).map(
      ([name, property]: [string, any]) => ({
        name,
        type: property.type,
        ...(property.type === "relation"
          ? {
              relation: property.relation,
            }
          : {}),
      })
    );

    return NextResponse.json({
      success: true,
      database: data.title?.[0]?.plain_text,
      properties,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, message: error.message },
      { status: 500 }
    );
  }
}
