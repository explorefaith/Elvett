import 'package:flutter/material.dart';

import 'core/theme/app_scroll.dart';
import 'core/theme/app_theme.dart';
import 'ui/screens/splash_screen.dart';

class MeowPackApp extends StatelessWidget {
  const MeowPackApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'MeowPack',
      debugShowCheckedModeBanner: false,
      theme: buildThemeData(),
      themeMode: ThemeMode.light,
      scrollBehavior: const AppScrollBehavior(),
      home: const SplashScreen(),
    );
  }
}
