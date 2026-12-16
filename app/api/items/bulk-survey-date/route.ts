import { NextResponse } from "next/server";
import { z, ZodError } from "zod";
import { isAdmin } from "@/lib/auth";
import { updateSurveyDateForOrg } from "@/lib/db";
import { organizationSchema, surveyDateSchema } from "@/lib/validation";

const schema = z.object({
  organization: z.string().trim().toUpperCase().pipe(organizationSchema),
  survey_date: surveyDateSchema,
});

export async function PATCH(request: Request) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: "인증이 필요합니다." }, { status: 401 });
  }

  let body: unknown;
  try { body = await request.json(); }
  catch {
    return NextResponse.json({ error: "요청 내용을 확인해 주세요." }, { status: 400 });
  }

  try {
    const { organization, survey_date } = schema.parse(body);
    const updated = await updateSurveyDateForOrg(organization, survey_date);
    return NextResponse.json({ updated }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json({ error: error.issues.map(issue => issue.message).join(", ") }, { status: 400 });
    }
    console.error("Bulk survey date update failed", error);
    return NextResponse.json({ error: "조사 일자 일괄 적용에 실패했습니다. 다시 시도해 주세요." }, { status: 500 });
  }
}
