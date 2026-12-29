import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';

/// The app sits on a soft sky page in light mode and deep navy in dark mode;
/// the surfaces themselves carry the liquid-glass depth.
class AmbientBackdrop extends StatelessWidget {
  const AmbientBackdrop({super.key, required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    return ColoredBox(color: AppColors.background, child: child);
  }
}
