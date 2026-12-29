import 'package:flutter/material.dart';

/// Elvett's single source of colour truth.
///
/// The raw brand scale stays available under its original names; the semantic
/// aliases below describe intent so components do not hard-code decorative
/// colours or pick unrelated accents.
class AppColors {
  const AppColors._();

  // Brand scale -------------------------------------------------------------
  static const white = Color(0xFFFFFFFF);
  static const ink = Color(0xFF141414);
  static const inkSoft = Color(0xFF3F3F46);
  // Both muted steps pass WCAG AA (4.5:1) on white for normal-size text.
  static const muted = Color(0xFF67676F);
  static const faint = Color(0xFF74747C);
  static const line = Color(0x1A141414);
  static const lineSoft = Color(0x0F141414);
  static const bronze = Color(0xFF9A6B43);
  static const bronzeBright = Color(0xFFC08A60);
  static const danger = Color(0xFFB3261E);
  static const success = Color(0xFF3F6F52);
  static const glassTint = Color(0xFFF0F4FA);
  static const glassFill = Color(0xB8FFFFFF);
  static const glassFillStrong = Color(0xD9FFFFFF);
  static const glassRim = Color(0xFFFFFFFF);
  static const shadow = Color(0x14000000);
  static const shadowStrong = Color(0x24000000);

  // Semantic aliases --------------------------------------------------------
  static const background = white;
  static const surface = white;
  static const surfaceMuted = Color(0xFFF6F7F9);
  static const textPrimary = ink;
  static const textSecondary = inkSoft;
  static const textMuted = muted;
  static const textFaint = faint;
  static const border = line;
  static const borderSubtle = lineSoft;
  static const focus = ink;
  static const focusRing = Color(0x308A5732);
  static const brand = bronze;
  static const brandBright = bronzeBright;
  static const brandSurface = Color(0xFFF6EFE8);

  // Status colours and their tinted surfaces (all pass AA together) --------
  static const successSurface = Color(0xFFE7F1EA);
  static const errorSurface = Color(0xFFF8E7E4);
  static const warning = Color(0xFF8A5A12);
  static const warningSurface = Color(0xFFF7EDD8);
  static const info = Color(0xFF1560C9);
  static const infoSurface = Color(0xFFE4F1FF);
  static const accent = Color(0xFF5D3BD8);
  static const accentSurface = Color(0xFFEFE8FF);
  static const neutral = Color(0xFF5B6472);
  static const neutralSurface = Color(0xFFEEF1F5);
  static const gameAccent = Color(0xFF9A4F20);
  static const gameAccentSurface = Color(0xFFFFF1DF);

  // Supporting fills and icon accents --------------------------------------
  static const star = Color(0xFFB07418);
  static const starEmpty = Color(0xFFD8DCE3);
  static const skeletonBase = Color(0xFFE6EBF2);
  static const skeletonHighlight = Color(0xFFF7F9FC);
  static const stickyShadow = Color(0x12141414);
  static const shadowSoft = Color(0x0F000000);
  static const shadowMedium = Color(0x1F141414);
}
