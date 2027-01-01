import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';

import '../../core/app_services.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_icons.dart';
import '../../core/theme/app_motion.dart';
import '../../core/theme/app_scroll.dart';
import '../../core/theme/app_text.dart';
import '../../core/utils/responsive.dart';
import '../../ui/components/ambient_backdrop.dart';
import '../../ui/components/dock.dart';
import '../../ui/components/glass_button.dart';
import '../../ui/components/glass_dialog.dart';
import 'downloads/downloads_screen.dart';
import 'home/home_screen.dart';
import 'profile/profile_screen.dart';
import 'search/search_screen.dart';

class ShellScreen extends StatefulWidget {
  const ShellScreen({super.key});

  @override
  State<ShellScreen> createState() => _ShellScreenState();
}

class _ShellScreenState extends State<ShellScreen>
    with SingleTickerProviderStateMixin, WidgetsBindingObserver {
  int _selectedIndex = 0;
  final Set<int> _visited = {0};
  late final AnimationController _tabAnimation;
  late final CurvedAnimation _tabCurve;
  late final Animation<double> _tabFade;
  late Animation<Offset> _tabSlide;
  final List<ScrollController> _controllers = List.generate(4, (_) => ScrollController());
  final ValueNotifier<bool> _dockTucked = ValueNotifier(false);
  static final Set<TargetPlatform> _allPlatforms = TargetPlatform.values.toSet();
  bool _reduced = false;
  bool _initialized = false;
  bool _installDialogOpen = false;
  Timer? _updateTimer;
  late final _downloads = AppServices.instance.downloads;
  late final _updates = AppServices.instance.updates;
  late final _autoUpdates = AppServices.instance.autoUpdates;
  late final _systemNotifications = AppServices.instance.systemNotifications;

  static const _pages = [
    HomeScreen(),
    SearchScreen(),
    DownloadsScreen(),
    ProfileScreen(),
  ];

  @override
  void initState() {
    super.initState();
    _tabAnimation = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 300),
      value: 1,
    );
    _tabCurve = CurvedAnimation(parent: _tabAnimation, curve: AppMotion.ease);
    _tabFade = Tween<double>(begin: 0.6, end: 1).animate(_tabCurve);
    _tabSlide = Tween<Offset>(begin: Offset.zero, end: Offset.zero).animate(_tabCurve);
    _downloads.installPermissionRequest.addListener(_onInstallPermissionRequest);
    WidgetsBinding.instance.addObserver(this);
    // Check right away on entering the shell and periodically while it stays
    // open, so a release published mid-session is picked up automatically.
    _updateTimer = Timer.periodic(
      const Duration(hours: 6),
      (_) {
        unawaited(_updates.checkForUpdate());
        unawaited(_autoUpdates.checkForUpdates());
        unawaited(_systemNotifications.refreshTrending());
      },
    );
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      _onInstallPermissionRequest();
      unawaited(_updates.checkForUpdate());
      unawaited(_autoUpdates.checkForUpdates());
      _systemNotifications.markShellReady();
      unawaited(_systemNotifications.ensurePermission());
      unawaited(_systemNotifications.refreshTrending());
    });
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      unawaited(_updates.checkForUpdate());
      unawaited(_autoUpdates.checkForUpdates());
      unawaited(_systemNotifications.onAppResumed());
    }
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _reduced = AppMotion.reduced(context);
    if (!_initialized) {
      _initialized = true;
      if (_reduced) _tabAnimation.value = 1;
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _updateTimer?.cancel();
    _downloads.installPermissionRequest.removeListener(_onInstallPermissionRequest);
    _tabAnimation.dispose();
    _tabCurve.dispose();
    _dockTucked.dispose();
    for (final controller in _controllers) {
      controller.dispose();
    }
    super.dispose();
  }

  void _onInstallPermissionRequest() {
    if (_installDialogOpen || !mounted) return;
    final id = _downloads.installPermissionRequest.value;
    if (id == null) return;
    _downloads.clearInstallPermissionRequest(id);
    _installDialogOpen = true;
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      if (!mounted) {
        _installDialogOpen = false;
        return;
      }
      final allow = await showDialog<bool>(
        context: context,
        barrierDismissible: false,
        builder: (dialogContext) => GlassDialog(
          title: 'Allow app installation?',
          actions: [
            GlassButton(
              text: 'Not now',
              style: GlassButtonStyle.secondary,
              height: 40,
              width: 96,
              onPressed: () => Navigator.of(dialogContext).pop(false),
            ),
            GlassButton(
              text: 'Open settings',
              height: 40,
              width: 132,
              onPressed: () => Navigator.of(dialogContext).pop(true),
            ),
          ],
          child: Text(
            'MeowPack only installs APKs whose checksum it has verified. Android needs your permission to install apps from MeowPack. On the next screen, turn on “Allow from this source” and come back — installation continues automatically.',
            style: AppText.sans(13, color: AppColors.textSecondary, height: 1.45),
          ),
        ),
      );
      _installDialogOpen = false;
      if (!mounted) return;
      if (allow == true) {
        await _downloads.requestInstallPermission(id);
      } else {
        await _downloads.declineInstallPermission(id);
      }
      if (!mounted) return;
      if (_downloads.installPermissionRequest.value != null) {
        _onInstallPermissionRequest();
      }
    });
  }

  void _setTucked(bool value) {
    if (_dockTucked.value == value) return;
    _dockTucked.value = value;
  }

  bool _onScroll(ScrollNotification notification) {
    if (notification.depth != 0 || notification.metrics.axis != Axis.vertical) return false;
    if (notification is UserScrollNotification) {
      if (notification.direction == ScrollDirection.forward &&
          notification.metrics.pixels > notification.metrics.minScrollExtent + 12) {
        _setTucked(true);
      } else if (notification.direction != ScrollDirection.forward) {
        _setTucked(false);
      }
    } else if (notification is ScrollUpdateNotification) {
      if (notification.metrics.pixels <= notification.metrics.minScrollExtent + 4) {
        _setTucked(false);
      }
    } else if (notification is ScrollEndNotification) {
      _setTucked(false);
    }
    return false;
  }

  void _select(int index) {
    if (index == _selectedIndex) {
      // Re-tapping the active tab smoothly glides back to the top.
      smoothScrollToTop(_controllers[index]);
      _setTucked(false);
      return;
    }
    final direction = index > _selectedIndex ? 1 : -1;
    setState(() {
      _selectedIndex = index;
      _visited.add(index);
      _tabSlide = Tween<Offset>(
        begin: Offset(0.045 * direction, 0.012),
        end: Offset.zero,
      ).animate(_tabCurve);
    });
    _setTucked(false);
    if (_reduced) {
      _tabAnimation.value = 1;
    } else {
      _tabAnimation.forward(from: 0);
    }
  }

  @override
  Widget build(BuildContext context) {
    final keyboardOpen = MediaQuery.viewInsetsOf(context).bottom > 60;
    return Scaffold(
      resizeToAvoidBottomInset: true,
      extendBody: true,
      body: AmbientBackdrop(
        child: Stack(
          children: [
            NotificationListener<ScrollNotification>(
              onNotification: _onScroll,
              // Tabs are built when first opened, so launching the app does not also
              // fetch or lay out Search, Downloads and Profile behind the home page.
              child: FadeTransition(
                opacity: _tabFade,
                child: SlideTransition(
                  position: _tabSlide,
                  child: IndexedStack(
                    index: _selectedIndex,
                    children: [
                      for (var index = 0; index < _pages.length; index += 1)
                        _visited.contains(index)
                            ? PrimaryScrollController(
                                controller: _controllers[index],
                                automaticallyInheritForPlatforms: _allPlatforms,
                                child: _pages[index],
                              )
                            : const SizedBox.shrink(),
                    ],
                  ),
                ),
              ),
            ),
            if (!keyboardOpen)
              Positioned(
                left: 0,
                right: 0,
                bottom: 0,
                height: dockClearance(context) + 26,
                child: IgnorePointer(
                  child: DecoratedBox(
                    decoration: BoxDecoration(
                      gradient: LinearGradient(
                        begin: Alignment.topCenter,
                        end: Alignment.bottomCenter,
                        colors: [
                          AppColors.background.withValues(alpha: 0),
                          AppColors.background.withValues(alpha: 0.86),
                          AppColors.background,
                        ],
                        stops: const [0, 0.28, 1],
                      ),
                    ),
                  ),
                ),
              ),
          ],
        ),
      ),
      bottomNavigationBar: keyboardOpen
          ? null
          : ValueListenableBuilder<bool>(
              valueListenable: _dockTucked,
              builder: (context, tucked, _) => GlassDock(
                selectedIndex: _selectedIndex,
                onChanged: _select,
                tucked: tucked,
                items: const [
                  GlassDockItem(icon: AppIcons.discover, selectedIcon: AppIcons.discoverSelected, label: 'Discover'),
                  GlassDockItem(icon: AppIcons.search, selectedIcon: AppIcons.searchSelected, label: 'Search'),
                  GlassDockItem(icon: AppIcons.downloads, selectedIcon: AppIcons.downloadsSelected, label: 'Downloads'),
                  GlassDockItem(icon: AppIcons.profile, selectedIcon: AppIcons.profileSelected, label: 'Profile'),
                ],
              ),
            ),
    );
  }
}
