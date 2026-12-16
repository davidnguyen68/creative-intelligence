// Readings shaped like the per-ad Meta and BI reads Hyper-UA takes for Haru's Indonesia campaign (HYU-34): Meta's ad revenue
// ROAS around the 0.27 goal, a cost per install near $0.48 and D1 retention in the mid-twenties. The variant names are the
// ones the ad-briefs flow builds for the HaruDoku brief "Cat solves the grid".
export const NAMES = ['hda_vid_gameplay_catsolve_cute_wincta_15s_v1', 'hda_vid_gameplay_catsolve_cute_wincta_hook2_15s_v2', 'hda_vid_gameplay_catsolve_cute_wincta_20s_v3', 'hda_vid_gameplay_catsolve_cute_wincta_4x5_15s_v4'];

const ad = (variant_name, installs, spend, impressions, video_3s_views, link_clicks, ad_revenue_roas, d1_retention, d3_ad_revenue_per_install, proven = false) =>
  ({ variant_name, ...(proven ? { proven: true } : {}), installs, spend, impressions, video_3s_views, link_clicks, ad_revenue_roas, d1_retention, d3_ad_revenue_per_install });

export const week1 = { week_start: '2026-12-14', week_end: '2026-12-20', ads: [
  ad('Losing Freeze', 396, 190.1, 71200, 19900, 1030, 0.29, 0.27, 0.31, true),
  ad('Losing B Shield skill', 240, 118.3, 45100, 11800, 612, 0.25, 0.25, 0.27, true),
  ad(NAMES[0], 88, 41.8, 16400, 4600, 240, 0.28, 0.26, 0.29),
  ad(NAMES[1], 121, 58.2, 21300, 6900, 330, 0.34, 0.25, 0.30),
  ad(NAMES[2], 33, 16.1, 6100, 1500, 70, 0.31, 0.27, 0.30),
  ad(NAMES[3], 64, 30.9, 11800, 3000, 150, 0.19, 0.26, 0.28)
] };

export const week2 = { week_start: '2026-12-21', week_end: '2026-12-27', ads: [
  ad('Losing Freeze', 410, 197.4, 73800, 20700, 1060, 0.28, 0.27, 0.30, true),
  ad('Losing B Shield skill', 236, 117.0, 44200, 11500, 590, 0.26, 0.25, 0.28, true),
  ad(NAMES[0], 95, 45.6, 17900, 5000, 262, 0.29, 0.26, 0.29),
  ad(NAMES[1], 110, 53.0, 19800, 5000, 255, 0.29, 0.25, 0.29),
  ad(NAMES[2], 52, 25.1, 9300, 2700, 135, 0.33, 0.27, 0.31),
  ad(NAMES[3], 58, 28.0, 10900, 2900, 144, 0.30, 0.26, 0.29)
] };
