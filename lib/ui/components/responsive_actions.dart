import 'package:flutter/material.dart';

/// Two actions that sit side by side on normal widths and stack into
/// full-width buttons on very narrow screens or at large text scales.
class ResponsiveActions extends StatelessWidget {
  const ResponsiveActions({
    super.key,
    required this.leading,
    required this.trailing,
    this.spacing = 10,
  });

  final Widget leading;
  final Widget trailing;
  final double spacing;

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (context, constraints) {
        final scale = MediaQuery.textScalerOf(context).scale(1.0);
        final stack = constraints.maxWidth < 250 || scale > 1.45;
        if (stack) {
          return Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              leading,
              SizedBox(height: spacing),
              trailing,
            ],
          );
        }
        return Row(
          children: [
            Expanded(child: leading),
            SizedBox(width: spacing),
            Expanded(child: trailing),
          ],
        );
      },
    );
  }
}
