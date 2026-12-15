import { courseSourceHttp } from "@/domains/course-sources/course-source-http";

export async function PATCH(request: Request, { params }: { params: Promise<{ artifactId: string }> }) {
  return courseSourceHttp(request, "edit-draft", (await params).artifactId);
}
