import { NextRequest, NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/bff-client';

export async function GET(req: NextRequest) {
  try {
    const { search } = new URL(req.url);
    const backendRes = await fetchBackend(`/api/export${search}`, {
      method: 'GET',
    });

    if (!backendRes.ok) {
      return NextResponse.json(
        { success: false, error: 'Failed to generate Excel file' },
        { status: backendRes.status }
      );
    }

    const blob = await backendRes.blob();
    const headers = new Headers();
    headers.set('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    headers.set('Content-Disposition', 'attachment; filename="Komnottra_Expense_Ledger_2026.xlsx"');

    return new NextResponse(blob, {
      status: 200,
      headers,
    });
  } catch (error: any) {
    console.error('BFF Export error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to stream export from core service' },
      { status: 502 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const backendRes = await fetchBackend('/api/export', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    if (!backendRes.ok) {
      return NextResponse.json(
        { success: false, error: 'Failed to generate Demo Excel file' },
        { status: backendRes.status }
      );
    }

    const blob = await backendRes.blob();
    const headers = new Headers();
    headers.set('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    headers.set('Content-Disposition', 'attachment; filename="Komnottra_Demo_Expense_Ledger_2026.xlsx"');

    return new NextResponse(blob, {
      status: 200,
      headers,
    });
  } catch (error: any) {
    console.error('BFF Demo Export error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to stream demo export' },
      { status: 502 }
    );
  }
}
