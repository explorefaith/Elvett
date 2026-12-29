import 'package:flutter/material.dart';

class AppMotion {
  const AppMotion._();

  static const Duration fast = Duration(milliseconds: 160);
  static const Duration normal = Duration(milliseconds: 320);
  static const Duration slow = Duration(milliseconds: 520);
  static const Duration page = Duration(milliseconds: 260);

  static const Curve ease = Cubic(0.22, 1.0, 0.36, 1.0);
  static const Curve easeSoft = Cubic(0.25, 0.8, 0.25, 1.0);
  static const Curve easeIn = Cubic(0.4, 0.0, 1.0, 1.0);
  static const Curve spring = Curves.easeOutBack;

  /// Shared-axis curve used when a new page sticks in over the old one.
  static const Curve pageIn = Cubic(0.16, 1.0, 0.30, 1.0);
  static const Curve pageOut = Cubic(0.40, 0.0, 0.90, 0.55);

  static bool reduced(BuildContext context) =>
      MediaQuery.of(context).accessibleNavigation ||
      MediaQuery.of(context).disableAnimations;
}

/// The shared page transition used by [MeowPackPageRoute] and by the app's
/// [PageTransitionsTheme]: the incoming page sticks in from the trailing edge
/// with a soft fade and scale while the outgoing page settles back underneath.
Widget buildMeowPackPageTransition(
  BuildContext context,
  Animation<double> animation,
  Animation<double> secondaryAnimation,
  Widget child,
) {
  if (AppMotion.reduced(context)) return child;
  final curved = CurvedAnimation(parent: animation, curve: AppMotion.pageIn, reverseCurve: AppMotion.pageOut);
  final fade = CurvedAnimation(
    parent: animation,
    curve: const Interval(0.0, 0.85, curve: Curves.easeOut),
    reverseCurve: Curves.easeIn,
  );
  return FadeTransition(
    opacity: fade,
    child: SlideTransition(
      position: Tween<Offset>(begin: const Offset(0.045, 0), end: Offset.zero).animate(curved),
      child: child,
    ),
  );
}

/// Applies the sticky page transition to every Material route in the app.
class MeowPackPageTransitionsBuilder extends PageTransitionsBuilder {
  const MeowPackPageTransitionsBuilder();

  @override
  Widget buildTransitions<T>(
    PageRoute<T> route,
    BuildContext context,
    Animation<double> animation,
    Animation<double> secondaryAnimation,
    Widget child,
  ) {
    return buildMeowPackPageTransition(context, animation, secondaryAnimation, child);
  }
}

class MeowPackPageRoute<T> extends PageRouteBuilder<T> {
  MeowPackPageRoute({required WidgetBuilder builder, RouteSettings? settings})
      : super(
          settings: settings,
          transitionDuration: AppMotion.page,
          reverseTransitionDuration: const Duration(milliseconds: 220),
          pageBuilder: (context, animation, secondaryAnimation) => builder(context),
          transitionsBuilder: buildMeowPackPageTransition,
        );
}
