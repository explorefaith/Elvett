import 'package:flutter/material.dart';

import 'core/theme/app_scroll.dart';
import 'core/theme/app_theme.dart';
import 'ui/screens/splash_screen.dart';

class ElvettApp extends StatelessWidget {
  const ElvettApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Elvett',
      debugShowCheckedModeBanner: false,
      theme: buildThemeData(),
      scrollBehavior: const AppScrollBehavior(),
      home: const SplashScreen(),
    );
  }
}
