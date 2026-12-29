import 'package:flutter/material.dart';

/// The single Material Icons family used across MeowPack, with paired
/// outlined/selected glyphs so navigation and actions keep one optical weight.
class AppIcons {
  const AppIcons._();

  // Navigation (outlined default, rounded filled when selected)
  static const discover = Icons.grid_view_outlined;
  static const discoverSelected = Icons.grid_view_rounded;
  static const search = Icons.search_outlined;
  static const searchSelected = Icons.search_rounded;
  static const downloads = Icons.download_outlined;
  static const downloadsSelected = Icons.download_rounded;
  static const profile = Icons.person_outline_rounded;
  static const profileSelected = Icons.person_rounded;

  // Actions
  static const back = Icons.arrow_back_rounded;
  static const close = Icons.close_rounded;
  static const next = Icons.chevron_right_rounded;
  static const notifications = Icons.notifications_outlined;
  static const notificationsActive = Icons.notifications_rounded;
  static const bookmark = Icons.bookmark_outline_rounded;
  static const bookmarked = Icons.bookmark_rounded;
  static const share = Icons.share_outlined;
  static const copy = Icons.copy_rounded;
  static const done = Icons.done_rounded;
  static const searchClear = Icons.close_rounded;
  static const expand = Icons.expand_more_rounded;
  static const collapse = Icons.expand_less_rounded;
  static const pause = Icons.pause_rounded;
  static const play = Icons.play_arrow_rounded;
  static const retry = Icons.refresh_rounded;
  static const install = Icons.install_mobile_rounded;
  static const download = Icons.download_rounded;
  static const upload = Icons.upload_file_rounded;
  static const history = Icons.history_rounded;
  static const studio = Icons.android_rounded;
  static const layers = Icons.layers_outlined;

  // Status / metadata
  static const installed = Icons.verified_rounded;
  static const openExternal = Icons.open_in_new_rounded;
  static const website = Icons.language_rounded;
  static const source = Icons.code_rounded;
  static const privacy = Icons.privacy_tip_outlined;
  static const brokenImage = Icons.broken_image_outlined;
  static const empty = Icons.inbox_outlined;
  static const error = Icons.error_outline_rounded;
  static const feature = Icons.check_circle_outline_rounded;
  static const helpful = Icons.thumb_up_outlined;
  static const notHelpful = Icons.thumb_down_outlined;
}
