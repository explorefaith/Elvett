import 'package:flutter/material.dart';

import './app_colors.dart';
import './app_motion.dart';
import './app_spacing.dart';
import './app_text.dart';

const _pageTransitions = PageTransitionsTheme(
  builders: {
    TargetPlatform.android: MeowPackPageTransitionsBuilder(),
    TargetPlatform.iOS: MeowPackPageTransitionsBuilder(),
    TargetPlatform.fuchsia: MeowPackPageTransitionsBuilder(),
    TargetPlatform.linux: MeowPackPageTransitionsBuilder(),
    TargetPlatform.macOS: MeowPackPageTransitionsBuilder(),
    TargetPlatform.windows: MeowPackPageTransitionsBuilder(),
  },
);

ThemeData _buildTheme(Brightness brightness) {
  final scheme = ColorScheme(
    brightness: brightness,
    primary: AppColors.brand,
    onPrimary: AppColors.white,
    secondary: AppColors.pink,
    onSecondary: AppColors.navy,
    surface: AppColors.surface,
    onSurface: AppColors.textPrimary,
    error: AppColors.danger,
    onError: AppColors.white,
  );

  return ThemeData(
    useMaterial3: true,
    brightness: brightness,
    scaffoldBackgroundColor: AppColors.background,
    pageTransitionsTheme: _pageTransitions,
    colorScheme: scheme,
    iconTheme: IconThemeData(color: AppColors.textPrimary),
    textTheme: TextTheme(
      displayLarge: AppText.serif(44, weight: FontWeight.w500),
      displayMedium: AppText.serif(34, weight: FontWeight.w500),
      displaySmall: AppText.serif(24, weight: FontWeight.w500),
      headlineLarge: AppText.serif(22, weight: FontWeight.w600),
      headlineMedium: AppText.serif(18, weight: FontWeight.w500),
      headlineSmall: AppText.serif(16, weight: FontWeight.w500),
      titleLarge: AppText.serif(20, weight: FontWeight.w600),
      titleMedium: AppText.serif(16, weight: FontWeight.w500),
      titleSmall: AppText.serif(14, weight: FontWeight.w500),
      bodyLarge: AppText.sans(16),
      bodyMedium: AppText.sans(14),
      bodySmall: AppText.sans(12),
      labelLarge: AppText.label(13),
      labelMedium: AppText.label(12),
      labelSmall: AppText.label(11),
    ),
    elevatedButtonTheme: ElevatedButtonThemeData(
      style: ElevatedButton.styleFrom(
        backgroundColor: AppColors.brand,
        foregroundColor: AppColors.white,
        elevation: 2,
        shadowColor: AppColors.shadowStrong,
        minimumSize: const Size(double.infinity, 56),
        padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 14),
        side: BorderSide.none,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(28)),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: AppColors.textPrimary,
        backgroundColor: AppColors.surface,
        side: BorderSide(color: AppColors.border),
        elevation: 0,
        minimumSize: const Size(double.infinity, 56),
        padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 14),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(28)),
      ),
    ),
    textButtonTheme: TextButtonThemeData(
      style: TextButton.styleFrom(
        foregroundColor: AppColors.brand,
        minimumSize: const Size(double.infinity, 44),
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(22)),
      ),
    ),
    inputDecorationTheme: InputDecorationTheme(
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(AppRadius.md), borderSide: BorderSide(color: AppColors.border)),
      enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(AppRadius.md), borderSide: BorderSide(color: AppColors.border)),
      focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(AppRadius.md), borderSide: BorderSide(color: AppColors.focus, width: 1.4)),
      filled: true,
      fillColor: AppColors.surface,
      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      hintStyle: AppText.caption(12, color: AppColors.textFaint),
    ),
    snackBarTheme: SnackBarThemeData(
      behavior: SnackBarBehavior.floating,
      backgroundColor: AppColors.glassFillStrong,
      elevation: 0,
      contentTextStyle: AppText.sans(13, weight: FontWeight.w600, color: AppColors.textPrimary),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(22),
        side: BorderSide(color: AppColors.line),
      ),
    ),
    progressIndicatorTheme: ProgressIndicatorThemeData(color: AppColors.brand),
    dividerTheme: DividerThemeData(color: AppColors.borderSubtle),
    cardTheme: CardThemeData(
      color: AppColors.surface,
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(24),
        side: BorderSide(color: AppColors.borderSubtle),
      ),
    ),
  );
}

ThemeData buildThemeData() => _buildTheme(Brightness.light);

ThemeData buildDarkThemeData() => _buildTheme(Brightness.dark);

ThemeData build() => buildThemeData();
