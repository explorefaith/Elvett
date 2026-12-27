import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';
import '../../core/theme/app_text.dart';
import '../../data/models/models.dart';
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

    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: AppColors.white,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: AppColors.line, width: 1),
      ),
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
                    Text(_formatDate(review.createdAt), style: AppText.caption(11, color: AppColors.muted)),
                  ],
                ),
              ),
              // A sample review is labelled as one and never carries the
              // "installed" badge, which only a real download can earn.
              if (review.isDemo)
                const SampleBadge(label: 'Sample review')
              else if (review.verifiedInstall)
                _TintedBadge(
                  label: 'Installed',
                  color: AppColors.success.withValues(alpha: 0.1),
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
            Text(body, style: AppText.sans(13, color: AppColors.inkSoft)),
          ],
          if (developerReply != null && developerReply.isNotEmpty) ...[
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(color: AppColors.cream, borderRadius: BorderRadius.circular(12)),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Developer reply',
                    style: AppText.label(11, color: AppColors.bronze).copyWith(fontWeight: FontWeight.w700),
                  ),
                  const SizedBox(height: 4),
                  Text(developerReply, style: AppText.sans(12)),
                ],
              ),
            ),
          ],
          // Sample reviews cannot be voted on: nobody wrote them.
          if (!review.isDemo) ...[
            const SizedBox(height: 10),
            Row(
              children: [
                _VoteButton(
                  icon: Icons.thumb_up_outlined,
                  count: review.helpfulCount,
                  selected: review.myVote == 1,
                  onTap: onHelpful,
                ),
                const SizedBox(width: 12),
                _VoteButton(
                  icon: Icons.thumb_down_outlined,
                  count: review.notHelpfulCount,
                  selected: review.myVote == -1,
                  onTap: onNotHelpful,
                ),
                const Spacer(),
                if (onEdit != null)
                  TextButton(onPressed: onEdit, child: const Text('Edit')),
                if (onDelete != null)
                  TextButton(
                    onPressed: onDelete,
                    child: const Text('Delete', style: TextStyle(color: AppColors.danger)),
                  ),
                if (onReply != null)
                  TextButton(onPressed: onReply, child: const Text('Reply')),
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
    final fallback = Container(
      width: size,
      height: size,
      decoration: const BoxDecoration(color: AppColors.bronzeSoft, shape: BoxShape.circle),
      alignment: Alignment.center,
      child: Text(
        name.isNotEmpty ? name[0].toUpperCase() : 'E',
        style: AppText.serif(16, weight: FontWeight.w600, color: AppColors.bronze),
      ),
    );
    if (url.trim().isEmpty) return fallback;
    return ClipOval(
      child: SizedBox(
        width: size,
        height: size,
        child: CachedNetworkImage(
          imageUrl: url,
          fit: BoxFit.cover,
          fadeInDuration: const Duration(milliseconds: 180),
          placeholder: (_, __) => fallback,
          errorWidget: (_, __, ___) => fallback,
        ),
      ),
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

class _VoteButton extends StatelessWidget {
  const _VoteButton({required this.icon, required this.count, required this.selected, this.onTap});
  final IconData icon;
  final int count;
  final bool selected;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 16, color: selected ? AppColors.ink : AppColors.muted),
          const SizedBox(width: 4),
          Text(
            '$count',
            style: AppText.caption(11, color: selected ? AppColors.ink : AppColors.muted)
                .copyWith(fontWeight: selected ? FontWeight.w600 : FontWeight.w500),
          ),
        ],
      ),
    );
  }
}
