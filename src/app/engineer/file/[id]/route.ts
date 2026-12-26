import { NextResponse, type NextRequest } from "next/server";
import { getWordPressApiUrl } from "@/lib/wordpress";

const SESSION_COOKIES = ["wp_jwt", "wp_user_email", "wp_user_nicename", "wp_user_display_name"];

const message = (text: string, status: number) =>
  new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

function toLogin(request: NextRequest) {
  const response = new NextResponse(null, { status: 307, headers: { Location: "/engineer/login", "Cache-Control": "no-store" } });
  // An expired login has to be cleared, or the login page would send the person straight back.
  SESSION_COOKIES.filter((name) => request.cookies.has(name)).forEach((name) => response.cookies.delete(name));
  return response;
}

/**
 * Opens a training file: /engineer/file/<training entry>, or ?download=1 to save it.
 * WordPress checks the person's login each time and answers with a link that soon runs out.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d{1,10}$/.test(id)) return message("This training file isn't available.", 404);
  const token = request.cookies.get("wp_jwt")?.value;
  if (!token) return toLogin(request);

  const ask = (endpoint: string) =>
    fetch(getWordPressApiUrl(endpoint), { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });

  try {
    const download = request.nextUrl.searchParams.get("download") === "1";
    let answer = await ask(`atl/v1/training-files/${id}/link${download ? "?download=1" : ""}`);
    let url: string | undefined;
    const reason = async () => (await answer.clone().json()).code;

    if (answer.status === 404 && (await reason()) === "rest_no_route") {
      // No link service on this WordPress: fall back to the media library.
      answer = await ask(`wp/v2/training-files/${id}?_fields=acf`);
      const upload = answer.ok ? (await answer.json()).acf?.uploaded_file : null;
      if (upload) {
        answer = await ask(`wp/v2/media/${Number(upload?.id ?? upload)}?_fields=source_url`);
        if (answer.ok) url = (await answer.json()).source_url;
      }
    } else if (answer.ok) {
      url = (await answer.json()).url;
    }

    if (answer.status === 401 || answer.status === 403) {
      // "rest_forbidden" is about this one entry (an unpublished one), not about the person's login.
      return (await reason()) === "rest_forbidden" ? message("This training file isn't available.", 404) : toLogin(request);
    }
    if (answer.status === 404 || (answer.ok && !url)) return message("This training file isn't available.", 404);
    if (!url || new URL(url).host !== new URL(getWordPressApiUrl("")).host) throw new Error(`WordPress answered ${answer.status}`);
    return new NextResponse(null, { status: 307, headers: { Location: url, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
  } catch (err) {
    console.error("Training file could not be opened:", id, err);
    return message("The file couldn't be opened just now. Please try again in a minute.", 503);
  }
}
