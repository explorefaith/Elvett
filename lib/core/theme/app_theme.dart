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

/// A single white monochrome theme. Kept as a function so existing tests and
/// call sites continue to work unchanged.
ThemeData buildThemeData() => ThemeData(
  useMaterial3: true,
  brightness: Brightness.light,
  scaffoldBackgroundColor: AppColors.white,
  pageTransitionsTheme: _pageTransitions,
  colorScheme: const ColorScheme.light(
    primary: AppColors.ink,
    secondary: AppColors.inkSoft,
    surface: AppColors.white,
    error: AppColors.danger,
    onPrimary: AppColors.white,
    onSecondary: AppColors.white,
    onSurface: AppColors.ink,
    onError: AppColors.white,
  ),
  iconTheme: const IconThemeData(color: AppColors.ink),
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
      backgroundColor: AppColors.ink,
      foregroundColor: AppColors.white,
      elevation: 0,
      minimumSize: const Size(double.infinity, 56),
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
      side: BorderSide.none,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(28)),
    ),
  ),
  outlinedButtonTheme: OutlinedButtonThemeData(
    style: OutlinedButton.styleFrom(
      foregroundColor: AppColors.ink,
      backgroundColor: AppColors.white,
      side: BorderSide(color: AppColors.border),
      elevation: 0,
      minimumSize: const Size(double.infinity, 56),
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(28)),
    ),
  ),
  textButtonTheme: TextButtonThemeData(
    style: TextButton.styleFrom(
      foregroundColor: AppColors.ink,
      minimumSize: const Size(double.infinity, 44),
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(22)),
    ),
  ),
  inputDecorationTheme: InputDecorationTheme(
    border: OutlineInputBorder(borderRadius: BorderRadius.circular(AppRadius.md), borderSide: BorderSide(color: AppColors.border)),
    enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(AppRadius.md), borderSide: BorderSide(color: AppColors.border)),
    focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(AppRadius.md), borderSide: BorderSide(color: AppColors.focus, width: 1.2)),
    filled: true,
    fillColor: AppColors.white,
    contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
    hintStyle: AppText.caption(12, color: AppColors.textFaint),
  ),
  snackBarTheme: SnackBarThemeData(
    behavior: SnackBarBehavior.floating,
    backgroundColor: AppColors.glassFillStrong,
    elevation: 0,
    contentTextStyle: AppText.sans(13, weight: FontWeight.w600, color: AppColors.ink),
    shape: RoundedRectangleBorder(
      borderRadius: BorderRadius.circular(22),
      side: BorderSide(color: AppColors.line),
    ),
  ),
  progressIndicatorTheme: const ProgressIndicatorThemeData(color: AppColors.textPrimary),
  dividerTheme: const DividerThemeData(color: AppColors.borderSubtle),
);

ThemeData buildDarkThemeData() => buildThemeData();

ThemeData build() => buildThemeData();
