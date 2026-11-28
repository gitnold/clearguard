import { NextResponse } from "next/server";

export function POST() {
  return NextResponse.json(
    {
      error:
        "Transaction inspection is not implemented. This endpoint cannot approve or authorize a transaction.",
    },
    { status: 501 },
  );
}
