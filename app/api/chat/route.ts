import { NextResponse } from "next/server";

export async function POST() {
  return NextResponse.json(
    { error: "Not implemented. Chat agent arrives on Day 2." },
    { status: 501 }
  );
}
