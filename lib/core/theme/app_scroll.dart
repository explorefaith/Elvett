import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/physics.dart';

/// The spring-based scroll physics used by every MeowPack scroll view so touch
/// scrolling feels the same on Android, tablets and desktop pointers.
///
/// Compared with the stock bouncing physics this one is a little heavier and
/// settles with a softer spring, which gives every list a sticky, anchored
/// feel while still offering the familiar rubber-band edge.
class StickyScrollPhysics extends BouncingScrollPhysics {
  const StickyScrollPhysics({super.parent});

  @override
  StickyScrollPhysics applyTo(ScrollPhysics? ancestor) {
    return StickyScrollPhysics(parent: buildParent(ancestor));
  }

  @override
  double applyPhysicsToUserOffset(ScrollMetrics position, double offset) {
    // A small amount of drag resistance in range keeps content anchored under
    // the finger instead of skating away on quick swipes.
    if (!position.outOfRange) return offset * 0.965;
    return super.applyPhysicsToUserOffset(position, offset);
  }

  @override
  double frictionFactor(double overscrollFraction) => super.frictionFactor(overscrollFraction) * 0.86;

  @override
  SpringDescription get spring => SpringDescription.withDampingRatio(mass: 0.55, stiffness: 140, ratio: 1.02);

  @override
  double get minFlingVelocity => super.minFlingVelocity * 1.12;
}

const ScrollPhysics appScrollPhysics = StickyScrollPhysics(
  parent: AlwaysScrollableScrollPhysics(),
);

/// Horizontal rows use the same sticky feel without changing axis.
const ScrollPhysics appHorizontalScrollPhysics = StickyScrollPhysics(
  parent: AlwaysScrollableScrollPhysics(),
);

/// Animated scroll-to-top used when the active tab is tapped again.
Future<void> smoothScrollToTop(ScrollController controller) async {
  if (!controller.hasClients) return;
  final position = controller.position;
  if (position.pixels <= position.minScrollExtent) return;
  final distance = position.pixels - position.minScrollExtent;
  final millis = (240 + distance * 0.22).clamp(240, 520).round();
  await controller.animateTo(
    position.minScrollExtent,
    duration: Duration(milliseconds: millis),
    curve: Curves.easeOutCubic,
  );
}

/// Global scroll behaviour: sticky bouncing physics everywhere, no Android
/// stretch glow to fight the bounce, and mouse/trackpad drag support on wide
/// screens.
class AppScrollBehavior extends MaterialScrollBehavior {
  const AppScrollBehavior();

  @override
  ScrollPhysics getScrollPhysics(BuildContext context) => appScrollPhysics;

  @override
  Widget buildOverscrollIndicator(BuildContext context, Widget child, ScrollableDetails details) => child;

  @override
  Set<PointerDeviceKind> get dragDevices => {
        PointerDeviceKind.touch,
        PointerDeviceKind.mouse,
        PointerDeviceKind.stylus,
        PointerDeviceKind.invertedStylus,
        PointerDeviceKind.trackpad,
        PointerDeviceKind.unknown,
      };
}
