import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';
import '../../core/theme/app_motion.dart';
import '../../core/theme/app_text.dart';

class GlassDock extends StatelessWidget {
  const GlassDock({
    super.key,
    required this.selectedIndex,
    required this.onChanged,
    this.visible = true,
    this.items = const [],
  });

  final int selectedIndex;
  final ValueChanged<int> onChanged;
  final bool visible;
  final List<GlassDockItem> items;

  @override
  Widget build(BuildContext context) {
    final media = MediaQuery.of(context);
    final bottom = media.viewPadding.bottom;
    final keyboard = media.viewInsets.bottom;
    final show = visible && keyboard < 60;
    return AnimatedSlide(
      duration: AppMotion.normal,
      curve: AppMotion.ease,
      offset: show ? Offset.zero : const Offset(0, 1.2),
      child: AnimatedOpacity(
        duration: AppMotion.fast,
        opacity: show ? 1 : 0,
        child: Padding(
          padding: EdgeInsets.fromLTRB(18, 0, 18, bottom + 10),
          child: _DockSurface(
            selectedIndex: selectedIndex,
            onChanged: onChanged,
            items: items,
          ),
        ),
      ),
    );
  }
}

class GlassDockItem {
  const GlassDockItem({required this.icon, required this.selectedIcon, required this.label});
  final IconData icon;
  final IconData selectedIcon;
  final String label;
}

class _DockSurface extends StatelessWidget {
  const _DockSurface({required this.selectedIndex, required this.onChanged, required this.items});
  final int selectedIndex;
  final ValueChanged<int> onChanged;
  final List<GlassDockItem> items;

  @override
  Widget build(BuildContext context) {
    return Container(
      height: 74,
      decoration: BoxDecoration(
        color: AppColors.glassFillStrong,
        borderRadius: BorderRadius.circular(30),
        border: Border.all(color: AppColors.glassRim, width: 1),
        boxShadow: const [
          BoxShadow(color: AppColors.shadowStrong, blurRadius: 26, offset: Offset(0, 10)),
        ],
      ),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceEvenly,
        children: List.generate(items.length, (index) {
          final item = items[index];
          final selected = index == selectedIndex;
          return Expanded(
            child: GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTap: () => onChanged(index),
              child: AnimatedContainer(
                duration: const Duration(milliseconds: 260),
                curve: AppMotion.ease,
                margin: const EdgeInsets.symmetric(horizontal: 6, vertical: 8),
                decoration: BoxDecoration(
                  color: selected ? AppColors.ink.withValues(alpha: 0.08) : Colors.transparent,
                  borderRadius: BorderRadius.circular(20),
                ),
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Icon(
                      selected ? item.selectedIcon : item.icon,
                      size: 22,
                      color: selected ? AppColors.ink : AppColors.muted,
                    ),
                    const SizedBox(height: 2),
                    Text(
                      item.label,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: AppText.caption(10, color: selected ? AppColors.ink : AppColors.muted)
                          .copyWith(fontWeight: selected ? FontWeight.w700 : FontWeight.w500),
                    ),
                  ],
                ),
              ),
            ),
          );
        }),
      ),
    );
  }
}
