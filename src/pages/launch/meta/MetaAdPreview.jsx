import { For, Show, createSignal } from "solid-js";
import { MUTE, GREY } from "./metaStyle";

// Right-side ad preview on the Create new campaign screens. Shows one Feed card
// and one Stories/Reels card, like Ads Manager's own preview, with the draft's
// own media and text. Read-only; no interactivity beyond switching between Feed
// and Stories/Reels. Takes the shape the launch API returns.
//
// Props:
//   page_name:        identity shown as the Page name (no avatar: no URL in the API)
//   primary_text:     the paragraph above the image
//   headline:         below the image
//   description:      smaller line below the headline
//   cta_label:        text in the CTA button (not the id; use CTA_LABEL for that)
//   ads:              [{ slot_label, placement, thumbnail_url, is_video, has_media }]
//   compact?:         narrower view, both cards stacked
export default function MetaAdPreview(props) {
  const [tab, setTab] = createSignal("feed");
  const ads = () => props.ads || [];
  const feedAd = () => ads().find((a) => (a.placement || "").toLowerCase() === "feed") || ads()[0];
  const storyAd = () => ads().find((a) => (a.placement || "").toLowerCase() === "story") || ads()[0];
  const name = () => (props.page_name || "Your Page").trim();
  const avatar = () => (name()[0] || "A").toUpperCase();
  const cta = () => props.cta_label || "Learn more";
  // inColumn: rendered inside another column (CreatePage's right rail), so no
  // own width or stickiness; standalone: its own right column.
  return (
    <aside class={props.inColumn ? "w-full" : "w-full lg:w-[360px] shrink-0"}>
      <div class={props.inColumn ? "" : "sticky top-4"}>
        <div class="flex items-center gap-2 mb-2 border-b border-[#dcdfe3] dark:border-[#3e4042]">
          <Tab label="Feed" active={tab() === "feed"} onClick={() => setTab("feed")} />
          <Tab label="Stories and Reels" active={tab() === "story"} onClick={() => setTab("story")} />
        </div>
        <Show when={tab() === "feed"} fallback={<StoryCard ad={storyAd()} name={name()} avatar={avatar()} cta={cta()} />}>
          <FeedCard ad={feedAd()} name={name()} avatar={avatar()}
            primary={props.primary_text} headline={props.headline} description={props.description} cta={cta()} />
        </Show>
        <p class={`mt-2 text-[12px] ${GREY}`}>A sample of how one ad will look on Meta. Scroll to see other ads.</p>
      </div>
    </aside>
  );
}

const Tab = (p) => (
  <button type="button"
    class={`px-3 pb-2 pt-1.5 text-[13px] font-semibold border-b-2 ${
      p.active
        ? "border-[#0866ff] text-[#0866ff]"
        : "border-transparent text-[#606770] hover:text-[#1c1e21] dark:text-[#b0b3b8] dark:hover:text-[#e4e6eb]"
    }`}
    aria-current={p.active ? "page" : undefined}
    onClick={p.onClick}>
    {p.label}
  </button>
);

function Thumb(p) {
  return (
    <Show when={p.ad?.thumbnail_url} fallback={
      <div class={`${p.aspect} bg-[#f0f2f5] dark:bg-[#1e1f20] flex items-center justify-center text-center`}>
        <p class={`text-[12px] ${GREY} px-4`}>Add a video to see it here.</p>
      </div>
    }>
      <div class={`${p.aspect} bg-[#1c1e21] relative overflow-hidden`}>
        <img src={p.ad.thumbnail_url} alt="" class="absolute inset-0 w-full h-full object-cover" />
        <Show when={p.ad.is_video}>
          <span aria-hidden class="absolute inset-0 flex items-center justify-center">
            <span class="h-10 w-10 rounded-full bg-black/55 flex items-center justify-center text-white text-[14px]">▶</span>
          </span>
        </Show>
      </div>
    </Show>
  );
}

function Avatar(p) {
  return (
    <span class="inline-flex h-10 w-10 rounded-full bg-[#0866ff] text-white items-center justify-center text-[14px] font-bold">
      {p.letter}
    </span>
  );
}

function FeedCard(p) {
  return (
    <div class="bg-white dark:bg-[#242526] border border-[#dcdfe3] dark:border-[#3e4042] rounded-lg overflow-hidden shadow-sm">
      <div class="flex items-center gap-2 p-3">
        <Avatar letter={p.avatar} />
        <div class="min-w-0">
          <p class="text-[13px] font-semibold text-[#1c1e21] dark:text-[#e4e6eb] truncate">{p.name}</p>
          <p class="text-[11px] text-[#8a8d91]">Sponsored · <span aria-hidden>🌐</span></p>
        </div>
      </div>
      <Show when={p.primary}>
        <p class="px-3 pb-2 text-[13px] text-[#1c1e21] dark:text-[#e4e6eb] whitespace-pre-wrap break-words">
          {p.primary}
        </p>
      </Show>
      <Thumb ad={p.ad} aspect="aspect-square" />
      <div class="flex items-start justify-between gap-3 p-3 bg-[#f7f8fa] dark:bg-[#1e1f20]">
        <div class="min-w-0">
          <p class={`text-[11px] uppercase ${MUTE}`}>Facebook.com</p>
          <p class="text-[14px] font-semibold text-[#1c1e21] dark:text-[#e4e6eb] leading-snug break-words">
            {p.headline || "Your headline"}
          </p>
          <Show when={p.description}>
            <p class={`text-[12px] ${MUTE} mt-0.5 break-words`}>{p.description}</p>
          </Show>
        </div>
        <button type="button" disabled
          class="shrink-0 px-3 py-1.5 rounded-md text-[12px] font-semibold text-[#1c1e21] bg-[#e4e6eb] dark:text-[#e4e6eb] dark:bg-[#3a3b3c]">
          {p.cta}
        </button>
      </div>
      <div class="border-t border-[#dcdfe3] dark:border-[#3e4042] grid grid-cols-3 text-center">
        <For each={["Like", "Comment", "Share"]}>{(l) => (
          <span class={`py-2 text-[12px] ${MUTE}`}>{l}</span>
        )}</For>
      </div>
    </div>
  );
}

function StoryCard(p) {
  return (
    <div class="aspect-[9/16] w-full max-w-[280px] mx-auto rounded-2xl border border-[#dcdfe3] dark:border-[#3e4042] overflow-hidden relative bg-[#1c1e21]">
      <Thumb ad={p.ad} aspect="absolute inset-0" />
      <div class="absolute inset-x-3 top-3 h-0.5 bg-white/40 rounded-full">
        <span class="block h-0.5 w-1/3 bg-white rounded-full" />
      </div>
      <div class="absolute inset-x-3 top-5 flex items-center gap-2 text-white text-[12px]">
        <span class="inline-flex h-7 w-7 rounded-full bg-[#0866ff] items-center justify-center font-bold">{p.avatar}</span>
        <span class="font-semibold">{p.name}</span>
        <span class="opacity-80">· Sponsored</span>
      </div>
      <div class="absolute inset-x-3 bottom-3 flex items-center justify-between gap-3">
        <p class="text-white text-[13px] font-semibold flex-1 line-clamp-2 drop-shadow">{p.headline || "Your headline"}</p>
        <button type="button" disabled class="shrink-0 px-3 py-1.5 rounded-full bg-white/90 text-[#1c1e21] text-[12px] font-semibold">
          {p.cta}
        </button>
      </div>
    </div>
  );
}
