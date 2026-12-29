import 'package:flutter/material.dart';

import '../../core/app_services.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_icons.dart';
import '../../core/theme/app_motion.dart';
import '../../core/theme/app_text.dart';
import 'glass_button.dart';
import 'glass_icon_button.dart';
import 'glass_sheet.dart';

/// Opens the notifications sheet used by top-level tabs.
void showNotificationsSheet(BuildContext context) {
  final notifications = AppServices.instance.notifications;
  showModalBottomSheet<void>(
    context: context,
    backgroundColor: Colors.transparent,
    isScrollControlled: true,
    sheetAnimationStyle: const AnimationStyle(
      duration: AppMotion.normal,
      reverseDuration: AppMotion.fast,
    ),
    builder: (_) => GlassSheet(
      maxHeight: 0.7,
      child: SizedBox(
        height: MediaQuery.of(context).size.height * 0.5,
        child: AnimatedBuilder(
          animation: notifications,
          builder: (context, _) {
            if (!AppServices.instance.auth.isSignedIn) {
              return Center(
                child: Text('Sign in to see notifications.', style: AppText.sans(13, color: AppColors.textMuted)),
              );
            }
            final items = notifications.notifications;
            return Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        'Notifications',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: AppText.serif(20, weight: FontWeight.w600),
                      ),
                    ),
                    if (notifications.unreadCount > 0) ...[
                      const SizedBox(width: 8),
                      GlassButton(
                        text: 'Mark all read',
                        style: GlassButtonStyle.glass,
                        width: 118,
                        height: 36,
                        onPressed: notifications.markAllRead,
                      ),
                    ],
                  ],
                ),
                const SizedBox(height: 8),
                Expanded(
                  child: items.isEmpty
                      ? Center(
                          child: Text('Nothing new right now.', style: AppText.sans(13, color: AppColors.textMuted)),
                        )
                      : ListView.separated(
                          itemCount: items.length,
                          separatorBuilder: (_, _) => const Divider(height: 1, color: AppColors.border),
                          itemBuilder: (context, index) {
                            final item = items[index];
                            return ListTile(
                              contentPadding: EdgeInsets.zero,
                              title: Text(
                                item.title,
                                style: AppText.sans(13, weight: item.isRead ? FontWeight.w500 : FontWeight.w700),
                              ),
                              subtitle: Text(item.body, style: AppText.caption(12, color: AppColors.textMuted)),
                              trailing: item.isRead
                                  ? null
                                  : GlassIconButton(
                                      icon: AppIcons.done,
                                      size: 34,
                                      tooltip: 'Mark read',
                                      onPressed: () => notifications.markRead(item.id),
                                    ),
                            );
                          },
                        ),
                ),
              ],
            );
          },
        ),
      ),
    ),
  );
}

/// Bell button with the live unread badge.
class NotificationsButton extends StatelessWidget {
  const NotificationsButton({super.key, this.size = 44});

  final double size;

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: AppServices.instance.notifications,
      builder: (context, _) {
        return GlassIconButton(
          icon: AppIcons.notifications,
          size: size,
          tooltip: 'Notifications',
          badge: AppServices.instance.notifications.unreadCount,
          onPressed: () => showNotificationsSheet(context),
        );
      },
    );
  }
}
