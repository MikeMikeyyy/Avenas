// The home screen and lock screen widgets: the streak and today's workout
// (user request and canvas picks, 2026-11-26, "Home Screen Widget" canvas:
// small C, medium E, large F, and the lock screen's three, plus This Week's
// ring). Each person adds the ones they want; none shows by itself.
//
// They draw the snapshot the app writes (utils/widgetSnapshot.ts, through the
// module's setWidgetSnapshot into the app group) and work nothing out, like
// the Live Activity: every entry is what to show from its moment on (now, then
// each midnight and 3am for the days ahead), so a widget moves on to the next
// day without the app. In the app's own Dark Mode (the snapshot's isDark),
// never the phone's, with SF Rounded standing in for Nunito, as the Live
// Activity. A tap opens the Workout tab; the flame on the medium and large
// opens the streak page.

import SwiftUI
import WidgetKit

// ─── the snapshot (utils/widgetSnapshot.ts) ──────────────────────────────────

struct HomeSnapshot: Decodable {
  let v: Int
  let isDark: Bool
  let entries: [HomeEntryData]
}

struct HomeLift: Decodable {
  let name: String
  let sets: String
}

struct HomeWeek: Decodable {
  let labels: [String]
  let dots: [String]
  let done: Int
  let planned: Int
}

struct HomeStreak: Decodable {
  let count: Int
  let flame: Int
  let atRisk: Bool
  let lost: Bool
}

struct HomeSession: Decodable {
  let startMs: Double
  let pausedSec: Int
  let done: Int
  let total: Int
}

struct HomeEntryData: Decodable {
  let at: Double
  let kind: String
  let label: String
  let title: String
  let detail: String
  let programLine: String
  let short: String
  let inline: String
  let exercises: [HomeLift]
  let moreExercises: Int
  let week: HomeWeek
  let streak: HomeStreak
  let nudge: String
  let nudgeShort: String
  let session: HomeSession?
}

struct HomeEntry: TimelineEntry {
  let date: Date
  let data: HomeEntryData
  let isDark: Bool
}

private let weekLabels = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]

extension HomeEntry {
  /// The widget picker's preview.
  static let sample = HomeEntry(
    date: Date(),
    data: HomeEntryData(
      at: 0, kind: "workout", label: "TODAY", title: "Legs",
      detail: "Week 3 of 8 · 5 exercises", programLine: "Strength · Week 3 of 8",
      short: "Week 3 · 5 exercises", inline: "Legs today",
      exercises: [
        HomeLift(name: "Back Squat", sets: "4 × 5 · RPE 8"),
        HomeLift(name: "Romanian Deadlift", sets: "3 × 8 · RPE 8"),
        HomeLift(name: "Leg Press", sets: "3 × 10–12"),
        HomeLift(name: "Lying Leg Curl", sets: "3 × 12 + drop set"),
        HomeLift(name: "Standing Calf Raise", sets: "4 × 15"),
      ],
      moreExercises: 0,
      week: HomeWeek(labels: weekLabels, dots: ["done", "done", "rest", "today", "planned", "rest", "rest"], done: 2, planned: 4),
      streak: HomeStreak(count: 8, flame: 0, atRisk: false, lost: false),
      nudge: "", nudgeShort: "", session: nil),
    isDark: false)

  /// Before the app has written a snapshot (it writes one as it opens).
  static let notSetUp = HomeEntry(
    date: Date(),
    data: HomeEntryData(
      at: 0, kind: "noProgram", label: "AVENAS", title: "Open Avenas",
      detail: "Your workout and streak show here", programLine: "",
      short: "Your workout and streak", inline: "Open Avenas",
      exercises: [], moreExercises: 0,
      week: HomeWeek(labels: weekLabels, dots: ["rest", "rest", "rest", "rest", "rest", "rest", "rest"], done: 0, planned: 0),
      streak: HomeStreak(count: 0, flame: 0, atRisk: false, lost: false),
      nudge: "", nudgeShort: "", session: nil),
    isDark: false)
}

enum HomeTimeline {
  static func load() -> HomeSnapshot? {
    guard let json = UserDefaults(suiteName: avenasAppGroupId)?.string(forKey: AvenasSharedKeys.widget),
          let data = json.data(using: .utf8) else { return nil }
    return try? JSONDecoder().decode(HomeSnapshot.self, from: data)
  }

  /// The entry showing now, then every one after it.
  static func entries(now: Date) -> [HomeEntry] {
    guard let snapshot = load(), !snapshot.entries.isEmpty else { return [] }
    let all = snapshot.entries.map { HomeEntry(date: msDate($0.at), data: $0, isDark: snapshot.isDark) }
    let current = all.lastIndex(where: { $0.date <= now }) ?? 0
    var out = [HomeEntry(date: now, data: all[current].data, isDark: snapshot.isDark)]
    out.append(contentsOf: all[(current + 1)...].filter { $0.date > now })
    return out
  }
}

struct HomeProvider: TimelineProvider {
  func placeholder(in context: Context) -> HomeEntry { .sample }

  func getSnapshot(in context: Context, completion: @escaping (HomeEntry) -> Void) {
    if context.isPreview {
      completion(.sample)
      return
    }
    completion(HomeTimeline.entries(now: Date()).first ?? .notSetUp)
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<HomeEntry>) -> Void) {
    let entries = HomeTimeline.entries(now: Date())
    completion(Timeline(entries: entries.isEmpty ? [.notSetUp] : entries, policy: .atEnd))
  }
}

// ─── colours (constants/theme.ts) ────────────────────────────────────────────

/// ACCT_INK on light, ACCT on dark: the accent's words.
func homeAccentText(_ p: CardPalette) -> Color { p.isDark ? avenasAccent : Color(hex: 0x067A54) }
/// Today's ring in the week: ACCT_DEEP on light, ACCT on dark.
func homeTodayRing(_ p: CardPalette) -> Color { p.isDark ? avenasAccent : avenasAccentDeep }
/// replacedTextColor: the streak reminder's words.
func homeNudgeText(_ p: CardPalette) -> Color { p.isDark ? Color(hex: 0xFF9500) : Color(hex: 0xA65800) }

func homePalette(_ entry: HomeEntry) -> CardPalette { entry.isDark ? .dark : .light }

func roundedFont(_ size: CGFloat, _ weight: Font.Weight) -> Font {
  .system(size: size, weight: weight, design: .rounded)
}

let streakURL = URL(string: "avenas://streak")!
let workoutURL = URL(string: "avenas://workout")!

// ─── the flame (components/FlameIcon.tsx's path, constants/streakTiers.ts) ───

/// The streak flame, its body or its white core, from the app's SVG path
/// (viewBox x 4 to 20, y 2 to 26), the arcs as two curves each.
struct FlameShape: Shape {
  let core: Bool

  func path(in rect: CGRect) -> Path {
    let sx = rect.width / 16
    let sy = rect.height / 24
    func p(_ x: CGFloat, _ y: CGFloat) -> CGPoint {
      CGPoint(x: rect.minX + (x - 4) * sx, y: rect.minY + (y - 2) * sy)
    }
    var path = Path()
    if core {
      path.move(to: p(12, 12))
      path.addCurve(to: p(15, 20), control1: p(12.5, 15), control2: p(15, 15))
      path.addCurve(to: p(12, 23), control1: p(15, 21.657), control2: p(13.657, 23))
      path.addCurve(to: p(9, 20), control1: p(10.343, 23), control2: p(9, 21.657))
      path.addCurve(to: p(10, 16), control1: p(9, 18), control2: p(10, 18))
      path.addCurve(to: p(11.5, 17.5), control1: p(10, 17), control2: p(11, 17.5))
      path.addCurve(to: p(12, 12), control1: p(11, 15.5), control2: p(11.5, 13.5))
    } else {
      path.move(to: p(12, 2))
      path.addCurve(to: p(20, 18), control1: p(13, 8), control2: p(20, 10))
      path.addCurve(to: p(12, 26), control1: p(20, 22.418), control2: p(16.418, 26))
      path.addCurve(to: p(4, 18), control1: p(7.582, 26), control2: p(4, 22.418))
      path.addCurve(to: p(7, 9), control1: p(4, 14), control2: p(7, 13))
      path.addCurve(to: p(10, 13), control1: p(7, 12), control2: p(9, 13))
      path.addCurve(to: p(12, 2), control1: p(9, 9), control2: p(11, 5))
    }
    path.closeSubpath()
    return path
  }
}

/// Each tier's flame, pale tip to deep base: Orange, Green, Blue, Purple, Red.
private let flameStops: [[UInt32]] = [
  [0xFFC24D, 0xFF8A1F, 0xFF5300],
  [0xC9FFF7, 0x5CFFE9, 0x00FFDB],
  [0xA6D6FF, 0x45A8FF, 0x0087FF],
  [0xD9AEFF, 0xA84DFF, 0x8400FF],
  [0xFFA3B8, 0xFF4470, 0xE60037],
]

struct Flame: View {
  let tier: Int
  /// The streak gone: drawn faint.
  var dim: Bool = false
  @Environment(\.widgetRenderingMode) private var renderingMode

  var body: some View {
    ZStack {
      if renderingMode == .fullColor && !dim {
        let stops = flameStops[max(0, min(flameStops.count - 1, tier))].map { Color(hex: $0) }
        FlameShape(core: false).fill(LinearGradient(colors: stops, startPoint: .top, endPoint: .bottom))
        FlameShape(core: true).fill(Color.white.opacity(0.85))
      } else {
        FlameShape(core: false).fill(Color.primary.opacity(dim ? 0.35 : 1)).widgetAccentable()
      }
    }
    .aspectRatio(16.0 / 24.0, contentMode: .fit)
  }
}

func streakDaysText(_ s: HomeStreak) -> String {
  s.count == 1 ? "1 day" : "\(s.count) days"
}

// ─── shared pieces ───────────────────────────────────────────────────────────

/// "TODAY", "DONE TODAY", or "IN PROGRESS · 24:16" with the workout bar's dot.
struct HomeLabel: View {
  let entry: HomeEntry

  var body: some View {
    let p = homePalette(entry)
    let data = entry.data
    if let session = data.session {
      HStack(spacing: 5) {
        Circle().fill(session.startMs > 0 ? avenasAccent : pausedAmber).frame(width: 7, height: 7)
        if session.startMs > 0 {
          (Text("\(data.label) · ") + Text(msDate(session.startMs), style: .timer))
            .font(roundedFont(10, .heavy)).tracking(0.6).foregroundStyle(homeAccentText(p))
            .widgetAccentable()
        } else {
          Text("\(data.label) · \(formatFrozenElapsed(session.pausedSec))")
            .font(roundedFont(10, .heavy)).tracking(0.6).foregroundStyle(homeAccentText(p))
            .widgetAccentable()
        }
      }
    } else {
      Text(data.label)
        .font(roundedFont(10, .heavy)).tracking(0.6)
        .foregroundStyle(data.kind == "rest" || data.kind == "noProgram" ? p.ts : homeAccentText(p))
        .widgetAccentable()
    }
  }
}

/// A day of the week strip.
struct WeekDot: View {
  let kind: String
  let size: CGFloat
  let p: CardPalette

  var body: some View {
    let ring: CGFloat = size > 16 ? 2.5 : 2
    switch kind {
    case "done", "todayDone":
      ZStack {
        Circle().fill(avenasAccent).widgetAccentable()
        Image(systemName: "checkmark")
          .font(.system(size: size * 0.5, weight: .heavy))
          .foregroundStyle(p.isDark ? p.bg : Color.white)
      }
      .frame(width: size, height: size)
      .overlay {
        Circle()
          .stroke(kind == "todayDone" ? homeTodayRing(p) : Color.clear, lineWidth: 2)
          .padding(-3.5)
      }
    case "today":
      Circle().strokeBorder(homeTodayRing(p), lineWidth: ring).widgetAccentable()
        .frame(width: size, height: size)
    case "todayRest":
      ZStack {
        Circle().strokeBorder(homeTodayRing(p), lineWidth: ring).widgetAccentable()
        Circle().fill(p.ts.opacity(0.5)).frame(width: size * 0.23, height: size * 0.23)
      }
      .frame(width: size, height: size)
    case "planned":
      Circle().strokeBorder(p.ts.opacity(0.45), lineWidth: 1.5)
        .frame(width: size, height: size)
    case "missed":
      ZStack {
        Circle().fill(p.ts.opacity(0.14))
        Image(systemName: "xmark")
          .font(.system(size: size * 0.4, weight: .bold))
          .foregroundStyle(p.ts)
      }
      .frame(width: size, height: size)
    default:
      Circle().fill(p.ts.opacity(0.35))
        .frame(width: max(4, size * 0.23), height: max(4, size * 0.23))
        .frame(width: size, height: size)
    }
  }
}

/// The week, Monday to Sunday: its days' names (or first letters) over their dots.
struct WeekStrip: View {
  let entry: HomeEntry
  let dot: CGFloat
  let letters: Bool

  var body: some View {
    let p = homePalette(entry)
    let week = entry.data.week
    HStack(spacing: 0) {
      ForEach(Array(week.dots.enumerated()), id: \.offset) { i, kind in
        let today = kind.hasPrefix("today")
        let label = i < week.labels.count ? week.labels[i] : ""
        VStack(spacing: letters ? 4 : 5) {
          Text(letters ? String(label.prefix(1)) : label)
            .font(roundedFont(letters ? 9 : 10, today ? .black : .bold))
            .foregroundStyle(today ? p.tp : p.ts)
          WeekDot(kind: kind, size: dot, p: p)
        }
        .frame(maxWidth: .infinity)
      }
    }
  }
}

/// The streak as the medium widget has it, top right: the flame and the count.
struct StreakBadge: View {
  let entry: HomeEntry
  let flameHeight: CGFloat
  let size: CGFloat

  var body: some View {
    let s = entry.data.streak
    HStack(spacing: 4) {
      Flame(tier: s.flame, dim: s.lost).frame(height: flameHeight)
      Text("\(s.count)").font(roundedFont(size, .black)).foregroundStyle(homePalette(entry).tp)
    }
  }
}

// ─── small: C ────────────────────────────────────────────────────────────────

struct HomeSmallView: View {
  let entry: HomeEntry

  var body: some View {
    let p = homePalette(entry)
    let data = entry.data
    VStack(alignment: .leading, spacing: 0) {
      HStack(spacing: 4) {
        Flame(tier: data.streak.flame, dim: data.streak.lost).frame(height: 20)
        Text(streakDaysText(data.streak)).font(roundedFont(14, .heavy)).foregroundStyle(p.tp)
      }
      Spacer(minLength: 4)
      if !data.nudge.isEmpty {
        Text(data.nudge)
          .font(roundedFont(10, .heavy)).foregroundStyle(homeNudgeText(p))
          .lineLimit(2).minimumScaleFactor(0.85)
      } else {
        HomeLabel(entry: entry)
      }
      Text(data.title)
        .font(roundedFont(19, .black)).foregroundStyle(p.tp)
        .lineLimit(2).minimumScaleFactor(0.75)
      Spacer(minLength: 6)
      WeekStrip(entry: entry, dot: 14, letters: true)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
  }
}

// ─── medium: E ───────────────────────────────────────────────────────────────

struct HomeMediumView: View {
  let entry: HomeEntry

  var body: some View {
    let p = homePalette(entry)
    let data = entry.data
    VStack(spacing: 0) {
      HStack(alignment: .top, spacing: 8) {
        VStack(alignment: .leading, spacing: 1) {
          HomeLabel(entry: entry)
          Text(data.title)
            .font(roundedFont(22, .black)).foregroundStyle(p.tp)
            .lineLimit(1).minimumScaleFactor(0.7)
          // It can hold a program's name, which wraps, never cut short.
          Text(data.nudge.isEmpty ? data.detail : data.nudge)
            .font(roundedFont(12, data.nudge.isEmpty ? .semibold : .heavy))
            .foregroundStyle(data.nudge.isEmpty ? p.ts : homeNudgeText(p))
            .lineLimit(2).minimumScaleFactor(0.85)
        }
        Spacer(minLength: 0)
        Link(destination: streakURL) {
          StreakBadge(entry: entry, flameHeight: 26, size: 20)
        }
      }
      Spacer(minLength: 6)
      if let session = data.session {
        SessionBar(session: session, p: p)
      } else {
        WeekStrip(entry: entry, dot: 22, letters: false)
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity)
  }
}

/// A workout under way: how many of its sets are done.
struct SessionBar: View {
  let session: HomeSession
  let p: CardPalette

  var body: some View {
    let share = session.total > 0 ? CGFloat(session.done) / CGFloat(session.total) : 0
    GeometryReader { geo in
      ZStack(alignment: .leading) {
        Capsule().fill(p.ts.opacity(0.14))
        Capsule().fill(avenasAccent).frame(width: max(8, geo.size.width * share)).widgetAccentable()
      }
    }
    .frame(height: 8)
  }
}

// ─── large: F ────────────────────────────────────────────────────────────────

struct HomeLargeView: View {
  let entry: HomeEntry

  var body: some View {
    let p = homePalette(entry)
    let data = entry.data
    VStack(alignment: .leading, spacing: 0) {
      HStack(alignment: .top, spacing: 8) {
        VStack(alignment: .leading, spacing: 1) {
          HomeLabel(entry: entry)
          Text(data.title)
            .font(roundedFont(26, .black)).foregroundStyle(p.tp)
            .lineLimit(2).minimumScaleFactor(0.75)
          Text(data.programLine.isEmpty ? data.detail : data.programLine)
            .font(roundedFont(12, .semibold)).foregroundStyle(p.ts)
            .lineLimit(2).minimumScaleFactor(0.85)
          if !data.nudge.isEmpty {
            Text(data.nudge)
              .font(roundedFont(12, .heavy)).foregroundStyle(homeNudgeText(p))
              .lineLimit(1).minimumScaleFactor(0.8)
          }
        }
        Spacer(minLength: 0)
        Link(destination: streakURL) {
          VStack(spacing: 0) {
            StreakBadge(entry: entry, flameHeight: 29, size: 24)
            Text("day streak").font(roundedFont(10, .bold)).foregroundStyle(p.ts)
          }
        }
      }
      Spacer(minLength: 8)
      if data.exercises.isEmpty {
        Text(data.programLine.isEmpty ? "" : data.detail)
          .font(roundedFont(14, .bold)).foregroundStyle(p.ts)
          .lineLimit(2)
      } else {
        VStack(spacing: 0) {
          ForEach(Array(data.exercises.enumerated()), id: \.offset) { i, lift in
            // The name keeps its room first; the sets shrink before either is
            // cut: "3 × 12–15 + drop set · RPE 9" beside a name like "Cable
            // Lateral Raise" is wider than a 375pt phone's large widget.
            HStack(spacing: 8) {
              Text(lift.name).font(roundedFont(13, .bold)).foregroundStyle(p.tp).lineLimit(1)
                .layoutPriority(1)
              Spacer(minLength: 4)
              Text(lift.sets).font(roundedFont(12, .semibold)).foregroundStyle(p.ts).lineLimit(1)
                .minimumScaleFactor(0.75)
            }
            .padding(.vertical, 6)
            if i < data.exercises.count - 1 || data.moreExercises > 0 {
              Rectangle().fill(p.tp.opacity(0.08)).frame(height: 1)
            }
          }
          if data.moreExercises > 0 {
            Text("+\(data.moreExercises) more")
              .font(roundedFont(11, .semibold)).foregroundStyle(p.ts)
              .frame(maxWidth: .infinity, alignment: .leading)
              .padding(.top, 5)
          }
        }
      }
      Spacer(minLength: 8)
      HStack {
        Text("THIS WEEK").font(roundedFont(10, .heavy)).tracking(0.6).foregroundStyle(p.ts)
        Spacer()
        Text("\(data.week.done) of \(data.week.planned) done").font(roundedFont(11, .bold)).foregroundStyle(p.ts)
      }
      .padding(.bottom, 8)
      WeekStrip(entry: entry, dot: 20, letters: false)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }
}

// ─── lock screen ─────────────────────────────────────────────────────────────

struct HomeCircularView: View {
  let entry: HomeEntry

  var body: some View {
    let s = entry.data.streak
    ZStack {
      AccessoryWidgetBackground()
      VStack(spacing: 0) {
        Flame(tier: s.flame, dim: s.lost).frame(height: 22)
        Text("\(s.count)").font(roundedFont(18, .black))
      }
    }
  }
}

struct HomeRectangularView: View {
  let entry: HomeEntry

  var body: some View {
    let data = entry.data
    VStack(alignment: .leading, spacing: 1) {
      Text(data.title).font(roundedFont(15, .black)).lineLimit(1).widgetAccentable()
      if !data.short.isEmpty {
        Text(data.short).font(roundedFont(12, .bold)).foregroundStyle(.secondary).lineLimit(2).minimumScaleFactor(0.85)
      }
      if !data.nudgeShort.isEmpty {
        Text(data.nudgeShort).font(roundedFont(12, .heavy)).lineLimit(1).minimumScaleFactor(0.8)
      } else {
        Text("\(Image(systemName: "flame.fill")) \(data.streak.count)-day streak")
          .font(roundedFont(12, .bold)).foregroundStyle(.secondary).lineLimit(1)
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }
}

struct HomeInlineView: View {
  let entry: HomeEntry

  var body: some View {
    Text("\(Image(systemName: "flame.fill")) \(entry.data.streak.count) · \(entry.data.inline)")
  }
}

// ─── the widgets ─────────────────────────────────────────────────────────────

struct HomeWidgetView: View {
  let entry: HomeEntry
  @Environment(\.widgetFamily) private var family

  var body: some View {
    switch family {
    case .accessoryInline:
      HomeInlineView(entry: entry)
        .containerBackground(for: .widget) { Color.clear }
        .widgetURL(workoutURL)
    case .accessoryCircular:
      HomeCircularView(entry: entry)
        .containerBackground(for: .widget) { Color.clear }
        .widgetURL(workoutURL)
    case .accessoryRectangular:
      HomeRectangularView(entry: entry)
        .containerBackground(for: .widget) { Color.clear }
        .widgetURL(workoutURL)
    case .systemLarge:
      HomeLargeView(entry: entry)
        .padding(16)
        .containerBackground(for: .widget) { homePalette(entry).bg }
        .widgetURL(workoutURL)
    case .systemMedium:
      HomeMediumView(entry: entry)
        .padding(15)
        .containerBackground(for: .widget) { homePalette(entry).bg }
        .widgetURL(workoutURL)
    default:
      HomeSmallView(entry: entry)
        .padding(15)
        .containerBackground(for: .widget) { homePalette(entry).bg }
        .widgetURL(workoutURL)
    }
  }
}

struct HomeWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "AvenasToday", provider: HomeProvider()) { entry in
      HomeWidgetView(entry: entry)
    }
    .configurationDisplayName("Today")
    .description("Today's workout, your week and your streak.")
    .supportedFamilies([.systemSmall, .systemMedium, .systemLarge, .accessoryInline, .accessoryCircular, .accessoryRectangular])
    .contentMarginsDisabled()
  }
}

/// This week's workouts done, of those it holds, as a ring (the lock screen).
struct WeekRingView: View {
  let entry: HomeEntry

  var body: some View {
    let week = entry.data.week
    Gauge(value: Double(min(week.done, max(week.planned, 1))), in: 0...Double(max(week.planned, 1))) {
      Text("Week")
    } currentValueLabel: {
      VStack(spacing: 0) {
        Text("\(week.done)/\(week.planned)").font(roundedFont(15, .black))
        Text("WEEK").font(roundedFont(8, .heavy)).foregroundStyle(.secondary)
      }
    }
    .gaugeStyle(.accessoryCircularCapacity)
    .widgetAccentable()
    .containerBackground(for: .widget) { Color.clear }
    .widgetURL(workoutURL)
  }
}

struct WeekRingWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "AvenasWeek", provider: HomeProvider()) { entry in
      WeekRingView(entry: entry)
    }
    .configurationDisplayName("This Week")
    .description("This week's workouts done.")
    .supportedFamilies([.accessoryCircular])
  }
}
