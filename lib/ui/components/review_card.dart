import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';
import '../../core/theme/app_icons.dart';
import '../../core/theme/app_spacing.dart';
import '../../core/theme/app_text.dart';
import '../../core/utils/responsive.dart';
import '../../data/models/models.dart';
import 'liquid_glass.dart';
import 'pressable.dart';
import 'sample_badge.dart';
import 'stars.dart';

class ReviewCard extends StatelessWidget {
  const ReviewCard({
    super.key,
    required this.review,
    this.onHelpful,
    this.onNotHelpful,
    this.onEdit,
    this.onDelete,
    this.onReply,
  });

  final Review review;
  final VoidCallback? onHelpful;
  final VoidCallback? onNotHelpful;
  final VoidCallback? onEdit;
  final VoidCallback? onDelete;
  final VoidCallback? onReply;

  @override
  Widget build(BuildContext context) {
    final rating = review.rating.toDouble();
    final userName = review.displayName;
    final title = review.title;
    final body = review.body;
    final developerReply = review.developerReply;
    final avatarUrl = review.avatarUrl;

    return LiquidGlass(
      radius: AppRadius.lg,
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              _Avatar(name: userName, url: avatarUrl),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(userName, style: AppText.sans(14, weight: FontWeight.w600)),
                    Text(_formatDate(review.createdAt), style: AppText.caption(11, color: AppColors.textMuted)),
                  ],
                ),
              ),
              // A sample review is labelled as one and never carries the
              // "installed" badge, which only a real download can earn.
              if (review.isDemo)
                const SampleBadge(label: 'Sample review')
              else if (review.verifiedInstall)
                const _TintedBadge(
                  label: 'Installed',
                  color: AppColors.successSurface,
                  textColor: AppColors.success,
                ),
            ],
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              Stars(rating: rating, size: 14),
              const SizedBox(width: 6),
              Text(rating.toStringAsFixed(1), style: AppText.sans(12, weight: FontWeight.w600)),
            ],
          ),
          if (title != null && title.isNotEmpty) ...[
            const SizedBox(height: 8),
            Text(title, style: AppText.sans(14, weight: FontWeight.w600)),
          ],
          if (body.isNotEmpty) ...[
            const SizedBox(height: 6),
            Text(body, style: AppText.sans(13, color: AppColors.textSecondary)),
          ],
          if (developerReply != null && developerReply.isNotEmpty) ...[
            const SizedBox(height: AppSpacing.sm),
            Container(
              padding: const EdgeInsetsDirectional.only(
                start: AppSpacing.sm,
                top: AppSpacing.xs,
                bottom: AppSpacing.xs,
              ),
              decoration: const BoxDecoration(
                border: BorderDirectional(
                  start: BorderSide(color: AppColors.brand, width: 2),
                ),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Developer reply',
                    style: AppText.label(11, color: AppColors.brand).copyWith(fontWeight: FontWeight.w700),
                  ),
                  const SizedBox(height: AppSpacing.xxs),
                  Text(developerReply, style: AppText.sans(12, color: AppColors.textSecondary)),
                ],
              ),
            ),
          ],
          // Sample reviews cannot be voted on: nobody wrote them.
          if (!review.isDemo) ...[
            const SizedBox(height: 10),
            Wrap(
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              spacing: 8,
              runSpacing: 6,
              children: [
                Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    _VoteButton(
                      icon: AppIcons.helpful,
                      label: 'Helpful',
                      count: review.helpfulCount,
                      selected: review.myVote == 1,
                      onTap: onHelpful,
                    ),
                    const SizedBox(width: AppSpacing.sm),
                    _VoteButton(
                      icon: AppIcons.notHelpful,
                      label: 'Not helpful',
                      count: review.notHelpfulCount,
                      selected: review.myVote == -1,
                      onTap: onNotHelpful,
                    ),
                  ],
                ),
                if (onEdit != null || onDelete != null || onReply != null)
                  Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: [
                      if (onEdit != null) _GlassPill(label: 'Edit', onTap: onEdit!),
                      if (onDelete != null)
                        _GlassPill(label: 'Delete', onTap: onDelete!, color: AppColors.danger),
                      if (onReply != null) _GlassPill(label: 'Reply', onTap: onReply!),
                    ],
                  ),
              ],
            ),
          ],
        ],
      ),
    );
  }

  String _formatDate(DateTime? date) {
    if (date == null) return '';
    final now = DateTime.now();
    final diff = now.difference(date);
    if (diff.inDays < 1) return 'Today';
    if (diff.inDays < 2) return 'Yesterday';
    if (diff.inDays < 7) return '${diff.inDays}d ago';
    return '${date.day}/${date.month}/${date.year}';
  }
}

/// The reviewer's picture when there is one, otherwise their initial.
class _Avatar extends StatelessWidget {
  const _Avatar({required this.name, required this.url});

  final String name;
  final String url;

  @override
  Widget build(BuildContext context) {
    const size = 36.0;
    const inner = 30.0;
    final fallback = Container(
      width: inner,
      height: inner,
      decoration: const BoxDecoration(color: AppColors.glassTint, shape: BoxShape.circle),
      alignment: Alignment.center,
      child: ExcludeSemantics(
        child: Text(
          name.isNotEmpty ? name[0].toUpperCase() : 'E',
          style: AppText.serif(14, weight: FontWeight.w600, color: AppColors.brand),
        ),
      ),
    );
    final picture = url.trim().isEmpty
        ? fallback
        : ClipOval(
            child: SizedBox(
              width: inner,
              height: inner,
              child: CachedNetworkImage(
                imageUrl: url,
                fit: BoxFit.cover,
                memCacheWidth: decodeWidth(context, inner, max: 160),
                memCacheHeight: decodeWidth(context, inner, max: 160),
                fadeInDuration: const Duration(milliseconds: 220),
                fadeInCurve: Curves.easeOut,
                placeholder: (_, _) => fallback,
                errorWidget: (_, _, _) => fallback,
              ),
            ),
          );
    return LiquidGlass(
      width: size,
      height: size,
      radius: size / 2,
      tone: LiquidGlassTone.light,
      elevated: false,
      child: Center(child: picture),
    );
  }
}

class _TintedBadge extends StatelessWidget {
  const _TintedBadge({required this.label, required this.color, required this.textColor});

  final String label;
  final Color color;
  final Color textColor;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(color: color, borderRadius: BorderRadius.circular(10)),
      child: Text(
        label,
        style: AppText.caption(10, color: textColor).copyWith(fontWeight: FontWeight.w600),
      ),
    );
  }
}

class _GlassPill extends StatelessWidget {
  const _GlassPill({required this.label, required this.onTap, this.color});

  final String label;
  final VoidCallback onTap;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    return Pressable(
      onTap: onTap,
      child: LiquidGlass(
        radius: 14,
        tone: LiquidGlassTone.light,
        elevated: false,
        padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 6),
        child: Text(label, style: AppText.label(11, color: color ?? AppColors.ink)),
      ),
    );
  }
}

class _VoteButton extends StatelessWidget {
  const _VoteButton({
    required this.icon,
    required this.label,
    required this.count,
    required this.selected,
    this.onTap,
  });
  final IconData icon;
  final String label;
  final int count;
  final bool selected;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      label: '$label, $count',
      selected: selected,
      child: Pressable(
        onTap: onTap,
        child: LiquidGlass(
          radius: 14,
          tone: LiquidGlassTone.light,
          elevated: false,
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(icon, size: 16, color: selected ? AppColors.textPrimary : AppColors.textMuted),
              const SizedBox(width: AppSpacing.xxs),
              Text(
                '$count',
                style: AppText.caption(11, color: selected ? AppColors.textPrimary : AppColors.textMuted)
                    .copyWith(fontWeight: selected ? FontWeight.w600 : FontWeight.w500),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
