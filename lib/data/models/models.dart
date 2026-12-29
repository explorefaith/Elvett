DateTime? parseIsoDate(dynamic value) {
  if (value == null) return null;
  if (value is DateTime) return value;
  return DateTime.tryParse(value.toString());
}

int asInt(dynamic value, {int fallback = 0}) {
  if (value == null) return fallback;
  if (value is int) return value;
  if (value is num) return value.toInt();
  final parsed = int.tryParse(value.toString());
  return parsed ?? fallback;
}

double asDouble(dynamic value, {double fallback = 0}) {
  if (value == null) return fallback;
  if (value is double) return value;
  if (value is num) return value.toDouble();
  final parsed = double.tryParse(value.toString());
  return parsed ?? fallback;
}

String asString(dynamic value, {String fallback = ''}) {
  if (value == null) return fallback;
  return value.toString();
}

List<String> asStringList(dynamic value) {
  if (value == null) return const [];
  if (value is List) return value.map((e) => e.toString()).toList();
  return const [];
}

Map<String, dynamic> asMap(dynamic value) {
  if (value is Map<String, dynamic>) return value;
  if (value is Map) return Map<String, dynamic>.from(value);
  return <String, dynamic>{};
}

class Profile {
  const Profile({
    required this.id,
    this.username,
    required this.displayName,
    this.avatarUrl,
    this.bio,
    required this.createdAt,
    required this.updatedAt,
  });

  final String id;
  final String? username;
  final String displayName;
  final String? avatarUrl;
  final String? bio;
  final DateTime? createdAt;
  final DateTime? updatedAt;

  factory Profile.fromJson(Map<String, dynamic> json) => Profile(
        id: asString(json['id']),
        username: json['username']?.toString(),
        displayName: asString(json['display_name'], fallback: 'MeowPack member'),
        avatarUrl: json['avatar_url']?.toString(),
        bio: json['bio']?.toString(),
        createdAt: parseIsoDate(json['created_at']),
        updatedAt: parseIsoDate(json['updated_at']),
      );
}

class Developer {
  const Developer({
    required this.id,
    this.userId,
    required this.name,
    required this.slug,
    this.avatarUrl,
    this.description,
    this.website,
    this.githubUsername,
    this.githubProfileUrl,
    this.verified = false,
    this.createdAt,
    this.updatedAt,
  });

  final String id;

  /// The MeowPack account behind this developer, when there is one. Developers
  /// imported from GitHub are profiles without an account, so this is null.
  final String? userId;
  final String name;
  final String slug;
  final String? avatarUrl;
  final String? description;
  final String? website;
  final String? githubUsername;
  final String? githubProfileUrl;
  final bool verified;
  final DateTime? createdAt;
  final DateTime? updatedAt;

  String get developerName => name;

  /// Where this profile came from: "github" for an imported GitHub account.
  String get profileSource => githubProfileUrl != null ? 'github' : 'meowpack';

  factory Developer.fromJson(Map<String, dynamic> json) => Developer(
        id: asString(json['id']),
        userId: json['user_id']?.toString(),
        name: asString(json['name'], fallback: asString(json['developer_name'], fallback: 'Independent developer')),
        slug: asString(json['slug']),
        avatarUrl: json['avatar_url']?.toString(),
        description: json['description']?.toString(),
        website: json['website']?.toString(),
        githubUsername: json['github_username']?.toString(),
        githubProfileUrl: json['github_profile_url']?.toString(),
        verified: json['verified'] == true,
        createdAt: parseIsoDate(json['created_at']),
        updatedAt: parseIsoDate(json['updated_at']),
      );
}

class AppCategory {
  const AppCategory({
    required this.id,
    required this.slug,
    required this.name,
    required this.appType,
    this.description,
    this.icon,
    this.appCount = 0,
    this.keywords = const [],
    required this.sortOrder,
  });

  final String id;
  final String slug;
  final String name;
  final String appType;
  final String? description;
  final String? icon;
  final int appCount;
  final List<String> keywords;
  final int sortOrder;

  factory AppCategory.fromJson(Map<String, dynamic> json) => AppCategory(
        id: asString(json['id']),
        slug: asString(json['slug']),
        name: asString(json['name']),
        appType: asString(json['app_type'], fallback: 'app'),
        description: json['description']?.toString(),
        icon: json['icon']?.toString(),
        appCount: asInt(json['app_count']),
        keywords: asStringList(json['keywords']),
        sortOrder: asInt(json['sort_order']),
      );
}

class Tag {
  const Tag({required this.id, required this.slug, required this.name, this.usageCount = 0});
  final String id;
  final String slug;
  final String name;
  final int usageCount;

  String get label => name;

  factory Tag.fromJson(Map<String, dynamic> json) => Tag(
        id: asString(json['id']),
        slug: asString(json['slug']),
        name: asString(json['name'], fallback: asString(json['label'])),
        usageCount: asInt(json['usage_count']),
      );
}

class Screenshot {
  const Screenshot({
    required this.id,
    required this.applicationId,
    required this.imageUrl,
    this.caption,
    required this.sortOrder,
  });

  final String id;
  final String applicationId;
  final String imageUrl;
  final String? caption;
  final int sortOrder;

  factory Screenshot.fromJson(Map<String, dynamic> json) => Screenshot(
        id: asString(json['id']),
        applicationId: asString(json['application_id']),
        imageUrl: asString(json['url'], fallback: asString(json['image_url'])),
        caption: json['alt_text']?.toString() ?? json['caption']?.toString(),
        sortOrder: asInt(json['sort_order']),
      );
}

class ApplicationVersion {
  const ApplicationVersion({
    required this.id,
    required this.applicationId,
    required this.versionName,
    required this.versionCode,
    this.releaseNotes,
    this.releaseDate,
    required this.minSdk,
    this.targetSdk,
    this.abiList = const [],
    required this.downloadSize,
    this.sha256,
    this.downloadUrl = '',
    this.githubReleaseUrl,
    this.githubTag,
    this.apkAssetName,
    this.isCurrent = false,
    this.createdAt,
  });

  final String id;
  final String applicationId;
  final String versionName;
  final int versionCode;
  final String? releaseNotes;
  final DateTime? releaseDate;
  final int minSdk;
  final int? targetSdk;
  final List<String> abiList;
  final int downloadSize;
  final String? sha256;
  final String downloadUrl;
  final String? githubReleaseUrl;
  final String? githubTag;
  final String? apkAssetName;
  final bool isCurrent;
  final DateTime? createdAt;

  factory ApplicationVersion.fromJson(Map<String, dynamic> json) => ApplicationVersion(
        id: asString(json['id']),
        applicationId: asString(json['application_id']),
        versionName: asString(json['version_name']),
        versionCode: asInt(json['version_code']),
        releaseNotes: json['release_notes']?.toString(),
        releaseDate: parseIsoDate(json['release_date']),
        minSdk: asInt(json['min_sdk'], fallback: 26),
        targetSdk: json['target_sdk'] == null ? null : asInt(json['target_sdk']),
        abiList: asStringList(json['architectures'] ?? json['abi_list']),
        downloadSize: asInt(json['download_size']),
        sha256: json['sha256']?.toString(),
        downloadUrl: asString(json['apk_download_url'], fallback: asString(json['download_url'])),
        githubReleaseUrl: json['github_release_url']?.toString(),
        githubTag: json['github_tag']?.toString(),
        apkAssetName: json['apk_asset_name']?.toString(),
        isCurrent: json['is_current'] == true,
        createdAt: parseIsoDate(json['created_at']),
      );
}

class Application {
  const Application({
    required this.id,
    required this.developerId,
    required this.categoryId,
    required this.name,
    this.slug = '',
    required this.packageName,
    required this.shortDescription,
    required this.description,
    this.featuredDescription,
    required this.appType,
    this.iconUrl,
    this.featureGraphicUrl,
    this.privacyPolicyUrl,
    this.websiteUrl,
    required this.status,
    required this.versionName,
    required this.versionCode,
    required this.minSdk,
    this.targetSdk,
    this.abiList = const [],
    this.permissions = const [],
    required this.downloadSize,
    this.sha256,
    this.releaseNotes,
    this.releaseDate,
    this.lastUpdatedAt,
    this.githubRepoFullName,
    this.githubReleaseUrl,
    this.githubTag,
    required this.ratingAverage,
    required this.ratingCount,
    required this.downloadCount,
    required this.featured,
    this.isEditorPick = false,
    this.isFree = true,
    this.createdAt,
    this.updatedAt,
    this.publishedAt,
    this.developer,
    this.category,
    this.tags = const [],
    this.tagNames = const [],
    this.features = const [],
    this.favouriteCount = 0,
    this.demoDownloads = 0,
    this.demoFavourites = 0,
    this.demoRating = 0,
    this.demoRatingCount = 0,
    this.isDemoListing = false,
    this.listingMeta = const {},
    this.screenshotUrls = const [],
  });

  final String id;
  final String developerId;
  final String categoryId;
  final String name;
  final String slug;
  final String packageName;
  final String shortDescription;
  final String description;
  final String? featuredDescription;
  final String appType;
  final String? iconUrl;
  final String? featureGraphicUrl;
  final String? privacyPolicyUrl;
  final String? websiteUrl;
  final String status;
  final String versionName;
  final int versionCode;
  final int minSdk;
  final int? targetSdk;
  final List<String> abiList;
  final List<String> permissions;
  final int downloadSize;
  final String? sha256;
  final String? releaseNotes;
  final DateTime? releaseDate;
  final DateTime? lastUpdatedAt;
  final String? githubRepoFullName;
  final String? githubReleaseUrl;
  final String? githubTag;
  final double ratingAverage;
  final int ratingCount;
  final int downloadCount;
  final bool featured;
  final bool isEditorPick;
  final bool isFree;
  final DateTime? createdAt;
  final DateTime? updatedAt;
  final DateTime? publishedAt;
  final Developer? developer;
  final AppCategory? category;
  final List<String> tags;

  /// Display labels for [tags], in the same order.
  final List<String> tagNames;
  final List<String> features;
  final List<String> screenshotUrls;

  // Real activity (ratingAverage, ratingCount, downloadCount, wishlists) and
  // seeded sample activity are stored separately. A listing shows both
  // together, and says when the sample data is what it is showing.
  final int favouriteCount;
  final int demoDownloads;
  final int demoFavourites;
  final double demoRating;
  final int demoRatingCount;
  final bool isDemoListing;
  final Map<String, dynamic> listingMeta;

  double get displayRating {
    final total = ratingCount + demoRatingCount;
    if (total == 0) return 0;
    return (ratingAverage * ratingCount + demoRating * demoRatingCount) / total;
  }

  int get displayRatingCount => ratingCount + demoRatingCount;
  int get displayDownloads => downloadCount + demoDownloads;
  bool get hasRatings => displayRatingCount > 0;
  bool get hasDemoStats => demoDownloads > 0 || demoRatingCount > 0 || demoFavourites > 0;

  bool get isGame => appType == 'game';
  String get developerName => developer?.name.isNotEmpty == true ? developer!.name : 'Independent developer';
  String get developerSlug => developer?.slug ?? '';
  String get categoryName => category?.name ?? (isGame ? 'Games' : 'Apps');
  String get categorySlug => category?.slug ?? '';
  String get displayIcon => (iconUrl != null && iconUrl!.isNotEmpty) ? iconUrl! : (featureGraphicUrl ?? '');

  /// True when the listing ships a cover graphic, including the GitHub
  /// repository preview many catalogue listings use as their cover.
  bool get hasArtwork => (featureGraphicUrl ?? '').trim().isNotEmpty;
  DateTime? get updatedDate => lastUpdatedAt ?? updatedAt ?? createdAt;

  factory Application.fromJson(Map<String, dynamic> json) {
    final developerJson = json['developer'];
    final categoryJson = json['category'];
    final nestedScreenshots = json['screenshots'];
    final screenshots = nestedScreenshots is List
        ? nestedScreenshots
            .map((e) => asMap(e)['url']?.toString() ?? asMap(e)['image_url']?.toString() ?? '')
            .where((e) => e.isNotEmpty)
            .toList()
        : const <String>[];
    return Application(
      id: asString(json['id']),
      developerId: asString(json['developer_id']),
      categoryId: asString(json['category_id']),
      name: asString(json['name'], fallback: 'Untitled app'),
      slug: asString(json['slug']),
      packageName: asString(json['package_name']),
      shortDescription: asString(json['short_description']),
      description: asString(json['description']),
      featuredDescription: json['featured_description']?.toString(),
      appType: asString(json['app_type'], fallback: 'app'),
      iconUrl: json['icon_url']?.toString(),
      featureGraphicUrl: json['feature_graphic_url']?.toString(),
      privacyPolicyUrl: json['privacy_policy_url']?.toString(),
      websiteUrl: json['website_url']?.toString(),
      status: asString(json['status'], fallback: 'published'),
      versionName: asString(json['version_name']),
      versionCode: asInt(json['version_code']),
      minSdk: asInt(json['min_sdk'], fallback: 26),
      targetSdk: json['target_sdk'] == null ? null : asInt(json['target_sdk']),
      abiList: asStringList(json['supported_architectures'] ?? json['abi_list']),
      permissions: asStringList(json['permissions']),
      downloadSize: asInt(json['download_size']),
      sha256: json['sha256']?.toString(),
      releaseNotes: json['release_notes']?.toString(),
      releaseDate: parseIsoDate(json['release_date']),
      lastUpdatedAt: parseIsoDate(json['last_updated_at']),
      githubRepoFullName: json['github_repo_full_name']?.toString(),
      githubReleaseUrl: json['github_release_url']?.toString(),
      githubTag: json['github_tag']?.toString(),
      ratingAverage: asDouble(json['rating_avg'] ?? json['rating_average']),
      ratingCount: asInt(json['rating_count']),
      downloadCount: asInt(json['download_count']),
      featured: json['is_featured'] == true || json['featured'] == true,
      isEditorPick: json['is_editor_pick'] == true,
      isFree: json['is_free'] != false,
      createdAt: parseIsoDate(json['created_at']),
      updatedAt: parseIsoDate(json['updated_at']),
      publishedAt: parseIsoDate(json['published_at']),
      developer: developerJson is Map ? Developer.fromJson(asMap(developerJson)) : null,
      category: categoryJson is Map ? AppCategory.fromJson(asMap(categoryJson)) : null,
      tags: asStringList(json['tags']),
      tagNames: asStringList(json['tag_names']),
      features: asStringList(json['features']).where((feature) => feature.trim().isNotEmpty).toList(),
      favouriteCount: asInt(json['favourite_count']),
      demoDownloads: asInt(json['demo_downloads']),
      demoFavourites: asInt(json['demo_favourites']),
      demoRating: asDouble(json['demo_rating']),
      demoRatingCount: asInt(json['demo_rating_count']),
      isDemoListing: json['is_demo_listing'] == true,
      listingMeta: asMap(json['listing_meta']),
      screenshotUrls: {...asStringList(json['screenshots']), ...screenshots}.toList(),
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'developer_id': developerId,
        'category_id': categoryId,
        'name': name,
        'slug': slug,
        'package_name': packageName,
        'short_description': shortDescription,
        'description': description,
        'featured_description': featuredDescription,
        'app_type': appType,
        'icon_url': iconUrl,
        'feature_graphic_url': featureGraphicUrl,
        'privacy_policy_url': privacyPolicyUrl,
        'website_url': websiteUrl,
        'status': status,
        'version_name': versionName,
        'version_code': versionCode,
        'min_sdk': minSdk,
        'target_sdk': targetSdk,
        'supported_architectures': abiList,
        'permissions': permissions,
        'download_size': downloadSize,
        'sha256': sha256,
        'release_notes': releaseNotes,
        'release_date': releaseDate?.toIso8601String(),
        'last_updated_at': lastUpdatedAt?.toIso8601String(),
        'github_repo_full_name': githubRepoFullName,
        'github_release_url': githubReleaseUrl,
        'github_tag': githubTag,
        'rating_avg': ratingAverage,
        'rating_count': ratingCount,
        'download_count': downloadCount,
        'is_featured': featured,
        'is_editor_pick': isEditorPick,
        'is_free': isFree,
        'created_at': createdAt?.toIso8601String(),
        'updated_at': updatedAt?.toIso8601String(),
        'published_at': publishedAt?.toIso8601String(),
        'tags': tags,
        'tag_names': tagNames,
        'features': features,
        'favourite_count': favouriteCount,
        'demo_downloads': demoDownloads,
        'demo_favourites': demoFavourites,
        'demo_rating': demoRating,
        'demo_rating_count': demoRatingCount,
        'is_demo_listing': isDemoListing,
        'listing_meta': listingMeta,
        'screenshots': screenshotUrls,
      };
}

class Review {
  const Review({
    required this.id,
    required this.applicationId,
    required this.userId,
    required this.rating,
    this.title,
    required this.body,
    required this.helpfulCount,
    required this.notHelpfulCount,
    this.verifiedInstall = false,
    this.developerReply,
    this.developerRepliedAt,
    this.myVote,
    this.author,
    this.app,
    this.isDemo = false,
    required this.createdAt,
    required this.updatedAt,
  });

  final String id;
  final String applicationId;
  final String userId;

  /// True for a seeded sample review. These are illustrative, are never shown
  /// as a verified install and cannot be voted on.
  final bool isDemo;
  final int rating;
  final String? title;
  final String body;
  final int helpfulCount;
  final int notHelpfulCount;
  final bool verifiedInstall;
  final String? developerReply;
  final DateTime? developerRepliedAt;
  final int? myVote;
  final Profile? author;
  final Application? app;
  final DateTime? createdAt;
  final DateTime? updatedAt;

  String get displayName =>
      (author?.displayName.isNotEmpty ?? false) ? author!.displayName : 'MeowPack user';
  String get avatarUrl => author?.avatarUrl ?? '';

  factory Review.fromJson(Map<String, dynamic> json) {
    final appJson = json['application'];
    final authorJson = json['author'];
    return Review(
      id: asString(json['id']),
      applicationId: asString(json['application_id']),
      userId: asString(json['user_id']),
      rating: asInt(json['rating']),
      title: json['title']?.toString(),
      body: asString(json['body']),
      helpfulCount: asInt(json['helpful_count']),
      notHelpfulCount: asInt(json['not_helpful_count']),
      verifiedInstall: json['verified_install'] == true,
      developerReply: json['developer_reply']?.toString(),
      developerRepliedAt: parseIsoDate(json['developer_reply_at'] ?? json['developer_replied_at']),
      myVote: json['my_vote'] == null ? null : asInt(json['my_vote']),
      author: authorJson is Map ? Profile.fromJson(asMap(authorJson)) : null,
      app: appJson is Map ? Application.fromJson(asMap(appJson)) : null,
      isDemo: json['is_demo'] == true,
      createdAt: parseIsoDate(json['created_at']),
      updatedAt: parseIsoDate(json['updated_at']),
    );
  }
}

class WishlistItem {
  const WishlistItem({
    required this.id,
    required this.applicationId,
    required this.kind,
    this.application,
    this.createdAt,
  });

  final String id;
  final String applicationId;
  final String kind;
  final Application? application;
  final DateTime? createdAt;

  factory WishlistItem.fromJson(Map<String, dynamic> json) => WishlistItem(
        id: asString(json['id']),
        applicationId: asString(json['application_id']),
        kind: asString(json['kind'], fallback: 'saved'),
        application: json['application'] is Map ? Application.fromJson(asMap(json['application'])) : null,
        createdAt: parseIsoDate(json['created_at']),
      );
}

class AppNotification {
  const AppNotification({
    required this.id,
    required this.userId,
    required this.type,
    required this.title,
    required this.body,
    this.applicationId,
    required this.isRead,
    required this.createdAt,
  });

  final String id;
  final String userId;
  final String type;
  final String title;
  final String body;
  final String? applicationId;
  final bool isRead;
  final DateTime? createdAt;

  factory AppNotification.fromJson(Map<String, dynamic> json) => AppNotification(
        id: asString(json['id']),
        userId: asString(json['user_id']),
        type: asString(json['type'], fallback: 'general'),
        title: asString(json['title']),
        body: asString(json['body']),
        applicationId: json['application_id']?.toString(),
        isRead: json['read_at'] != null || json['is_read'] == true,
        createdAt: parseIsoDate(json['created_at']),
      );
}

class PublishingJob {
  const PublishingJob({
    required this.id,
    this.applicationId,
    this.applicationName,
    this.applicationIconUrl,
    required this.status,
    this.message,
    this.error,
    this.createdAt,
    this.completedAt,
  });

  final String id;
  final String? applicationId;
  final String? applicationName;
  final String? applicationIconUrl;
  final String status;
  final String? message;
  final String? error;
  final DateTime? createdAt;
  final DateTime? completedAt;

  factory PublishingJob.fromJson(Map<String, dynamic> json) {
    final app = json['application'];
    final appMap = app is Map ? asMap(app) : const <String, dynamic>{};
    return PublishingJob(
      id: asString(json['id']),
      applicationId: json['application_id']?.toString(),
      applicationName: appMap['name']?.toString(),
      applicationIconUrl: appMap['icon_url']?.toString(),
      status: asString(json['status'], fallback: 'queued'),
      message: json['message']?.toString(),
      error: (json['error_message'] ?? json['error'])?.toString(),
      createdAt: parseIsoDate(json['created_at']),
      completedAt: parseIsoDate(json['completed_at']),
    );
  }
}

class SearchIntent {
  const SearchIntent({required this.intent, required this.confidence, this.filters});
  final String intent;
  final double confidence;
  final Map<String, dynamic>? filters;

  factory SearchIntent.fromJson(Map<String, dynamic> json) => SearchIntent(
        intent: asString(json['intent'] ?? json['category_name'] ?? json['category_slug']),
        confidence: asDouble(json['confidence']),
        filters: json['filters'] is Map ? asMap(json['filters']) : null,
      );
}

class SearchFilters {
  const SearchFilters({
    this.type,
    this.categorySlug,
    this.minRating,
    this.minDownloads,
    this.updatedWithinDays,
    this.publishedWithinDays,
    this.minSdk,
    this.architecture,
    this.freeOnly = false,
  });

  final String? type;
  final String? categorySlug;
  final double? minRating;
  final int? minDownloads;
  final int? updatedWithinDays;
  final int? publishedWithinDays;
  final int? minSdk;
  final String? architecture;
  final bool freeOnly;

  int get activeCount {
    int count = 0;
    if (type != null) count++;
    if (categorySlug != null) count++;
    if (minRating != null) count++;
    if (minDownloads != null) count++;
    if (updatedWithinDays != null) count++;
    if (publishedWithinDays != null) count++;
    if (minSdk != null) count++;
    if (architecture != null) count++;
    if (freeOnly) count++;
    return count;
  }

  SearchFilters copyWith({
    String? type,
    bool clearType = false,
    String? categorySlug,
    bool clearCategory = false,
    double? minRating,
    bool clearMinRating = false,
    int? minDownloads,
    bool clearMinDownloads = false,
    int? updatedWithinDays,
    bool clearUpdatedWithinDays = false,
    int? publishedWithinDays,
    bool clearPublishedWithinDays = false,
    int? minSdk,
    bool clearMinSdk = false,
    String? architecture,
    bool clearArchitecture = false,
    bool? freeOnly,
  }) {
    return SearchFilters(
      type: clearType ? null : (type ?? this.type),
      categorySlug: clearCategory ? null : (categorySlug ?? this.categorySlug),
      minRating: clearMinRating ? null : (minRating ?? this.minRating),
      minDownloads: clearMinDownloads ? null : (minDownloads ?? this.minDownloads),
      updatedWithinDays: clearUpdatedWithinDays ? null : (updatedWithinDays ?? this.updatedWithinDays),
      publishedWithinDays: clearPublishedWithinDays ? null : (publishedWithinDays ?? this.publishedWithinDays),
      minSdk: clearMinSdk ? null : (minSdk ?? this.minSdk),
      architecture: clearArchitecture ? null : (architecture ?? this.architecture),
      freeOnly: freeOnly ?? this.freeOnly,
    );
  }

  Map<String, dynamic> toRpcParams() {
    final params = <String, dynamic>{};
    if (type != null && type!.isNotEmpty) params['p_type'] = type;
    if (categorySlug != null && categorySlug!.isNotEmpty) params['p_category'] = categorySlug;
    if (minRating != null) params['p_min_rating'] = minRating;
    if (minDownloads != null) params['p_min_downloads'] = minDownloads;
    if (updatedWithinDays != null) {
      params['p_updated_after'] =
          DateTime.now().toUtc().subtract(Duration(days: updatedWithinDays!)).toIso8601String();
    }
    if (publishedWithinDays != null) {
      params['p_published_after'] =
          DateTime.now().toUtc().subtract(Duration(days: publishedWithinDays!)).toIso8601String();
    }
    if (minSdk != null) params['p_min_sdk'] = minSdk;
    if (architecture != null && architecture!.isNotEmpty) params['p_architecture'] = architecture;
    if (freeOnly) params['p_free_only'] = true;
    return params;
  }
}

class PublishRequest {
  const PublishRequest({
    required this.releaseUrl,
    required this.name,
    required this.shortDescription,
    required this.description,
    required this.appType,
    required this.categorySlug,
    required this.privacyPolicyUrl,
    this.websiteUrl,
    this.iconUrl,
    this.featuredDescription,
    this.tags = const [],
    this.screenshotUrls = const [],
  });

  final String releaseUrl;
  final String name;
  final String shortDescription;
  final String description;
  final String appType;
  final String categorySlug;
  final String privacyPolicyUrl;
  final String? websiteUrl;
  final String? iconUrl;
  final String? featuredDescription;
  final List<String> tags;
  final List<String> screenshotUrls;
}

class PublishResult {
  const PublishResult({
    required this.status,
    this.message,
    this.applicationId,
    this.errors = const [],
  });

  final String status;
  final String? message;
  final String? applicationId;
  final List<String> errors;

  bool get succeeded => status == 'published' || status == 'synced';

  factory PublishResult.fromJson(Map<String, dynamic> json) => PublishResult(
        status: asString(json['status'], fallback: 'failed'),
        message: json['message']?.toString(),
        applicationId: json['application_id']?.toString(),
        errors: asStringList(json['errors']),
      );
}

class DownloadRecord {
  const DownloadRecord({
    required this.id,
    required this.applicationId,
    this.appName = '',
    this.iconUrl = '',
    required this.packageName,
    required this.versionName,
    required this.versionCode,
    required this.assetUrl,
    required this.sha256,
    required this.sizeBytes,
    required this.localPath,
    required this.status,
    required this.progress,
    required this.downloadedBytes,
    this.message,
    required this.createdAt,
  });

  final String id;
  final String applicationId;
  final String appName;
  final String iconUrl;
  final String packageName;
  final String versionName;
  final int versionCode;
  final String assetUrl;
  final String? sha256;
  final int sizeBytes;
  final String? localPath;
  final String status;
  final double progress;
  final int downloadedBytes;
  final String? message;
  final DateTime? createdAt;

  static const queued = 'queued';
  static const running = 'running';
  static const paused = 'paused';
  static const completed = 'completed';
  static const failed = 'failed';
  static const canceled = 'canceled';

  bool get isActive => status == queued || status == running || status == paused;

  DownloadRecord copyWith({
    String? status,
    double? progress,
    int? downloadedBytes,
    String? localPath,
    String? message,
    int? sizeBytes,
  }) {
    return DownloadRecord(
      id: id,
      applicationId: applicationId,
      appName: appName,
      iconUrl: iconUrl,
      packageName: packageName,
      versionName: versionName,
      versionCode: versionCode,
      assetUrl: assetUrl,
      sha256: sha256,
      sizeBytes: sizeBytes ?? this.sizeBytes,
      localPath: localPath ?? this.localPath,
      status: status ?? this.status,
      progress: progress ?? this.progress,
      downloadedBytes: downloadedBytes ?? this.downloadedBytes,
      message: message ?? this.message,
      createdAt: createdAt,
    );
  }

  factory DownloadRecord.fromJson(Map<String, dynamic> json) => DownloadRecord(
        id: asString(json['id']),
        applicationId: asString(json['application_id']),
        appName: asString(json['app_name']),
        iconUrl: asString(json['icon_url']),
        packageName: asString(json['package_name']),
        versionName: asString(json['version_name']),
        versionCode: asInt(json['version_code']),
        assetUrl: asString(json['asset_url']),
        sha256: json['sha256']?.toString(),
        sizeBytes: asInt(json['size_bytes']),
        localPath: json['local_path']?.toString(),
        status: asString(json['status'], fallback: queued),
        progress: asDouble(json['progress']),
        downloadedBytes: asInt(json['downloaded_bytes']),
        message: json['message']?.toString(),
        createdAt: parseIsoDate(json['created_at']),
      );

  Map<String, dynamic> toJson() => {
        'id': id,
        'application_id': applicationId,
        'app_name': appName,
        'icon_url': iconUrl,
        'package_name': packageName,
        'version_name': versionName,
        'version_code': versionCode,
        'asset_url': assetUrl,
        'sha256': sha256,
        'size_bytes': sizeBytes,
        'local_path': localPath,
        'status': status,
        'progress': progress,
        'downloaded_bytes': downloadedBytes,
        'message': message,
        'created_at': createdAt?.toIso8601String(),
      };
}

class AuthState {
  const AuthState._(this.status, {this.userId, this.email, this.profile, this.error});
  final String status;
  final String? userId;
  final String? email;
  final Profile? profile;
  final String? error;

  static const loading = AuthState._('loading');
  static const signedOut = AuthState._('signedOut');
  static AuthState signedIn(String userId, String? email, Profile? profile) =>
      AuthState._('signedIn', userId: userId, email: email, profile: profile);
  static AuthState errorState(String message) => AuthState._('error', error: message);

  bool get isSignedIn => status == 'signedIn';
}
