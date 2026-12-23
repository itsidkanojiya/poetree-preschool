import 'dart:async';

import 'package:get/get.dart';

import '../../features/activities/activity_controller.dart';
import '../../features/activities/activity_list_view.dart';
import '../../features/activities/activity_models.dart';
import '../../features/activities/activity_places.dart';
import '../../features/activities/activity_play_view.dart';
import '../../features/animation/film_controllers.dart';
import '../../features/animation/film_subjects_view.dart';
import '../../features/animation/film_videos_view.dart';
import '../../features/books/subject_chapters_view.dart';
import '../../features/books/books_controllers.dart';
import '../../features/auth/auth_controller.dart';
import '../../features/auth/change_password_view.dart';
import '../../features/auth/choose_role_view.dart';
import '../../features/auth/school_id_view.dart';
import '../../features/auth/login_view.dart';
import '../../features/auth/registration_controller.dart';
import '../../features/auth/registration_view.dart';
import '../../features/gallery/gallery_media_view.dart';
import '../../features/gallery/gallery_view.dart';
import '../../features/messages/chats.dart';
import '../../features/messages/family_messages.dart';
import '../../features/notifications/inbox_controller.dart';
import '../../features/notifications/inbox_view.dart';
import '../../features/parent/child_controller.dart';
import '../../features/parent/children_controller.dart';
import '../../features/parent/parent_home_view.dart';
import '../../features/shared/blocked_view.dart';
import '../../features/stream/stream_controller.dart';
import '../../features/stream/stream_view.dart';
import '../../features/timetable/timetable_controller.dart';
import '../../features/timetable/timetable_view.dart';
import '../../features/teacher/homework_controller.dart';
import '../../features/teacher/homework_view.dart';
import '../../features/teacher/my_work_controller.dart';
import '../../features/teacher/my_work_view.dart';
import '../../features/teacher/register_controller.dart';
import '../../features/teacher/roster_controller.dart';
import '../../features/teacher/roster_view.dart';
import '../../features/teacher/register_view.dart';
import '../../features/teacher/teacher_home_view.dart';
import '../assets/app_assets.dart';
import '../offline/outbox.dart';

/// Controllers are registered through bindings rather than Get.put inside
/// widgets, so a route's dependencies are declared in one place and a rebuild
/// cannot quietly construct a second controller.
class AuthBinding extends Bindings {
  @override
  void dependencies() {
    Get.put<AuthController>(AuthController(), permanent: true);
  }
}

/// The child list and the selected child's data.
///
/// `permanent` because the selection has to survive moving between screens —
/// a parent who picks their second child should not find the first one selected
/// again on the next tab.
class ParentBinding extends Bindings {
  @override
  void dependencies() {
    final children = Get.put<ChildrenController>(
      ChildrenController(),
      permanent: true,
    );
    Get.put<ChildController>(ChildController(children), permanent: true);
    Get.put<FamilyMessagesController>(
      FamilyMessagesController(),
      permanent: true,
    );
    // The Home tile's unread count, ready before the child's home opens.
    Get.put<ChatsController>(ChatsController(), permanent: true);
    unawaited(Get.find<ChatsController>().load());
    InboxBinding().dependencies();
  }
}

class TeacherBinding extends Bindings {
  @override
  void dependencies() {
    Get.lazyPut<RegisterController>(
      () => RegisterController(Get.find<Outbox>()),
      fenix: true,
    );
    InboxBinding().dependencies();
  }
}

/// The inbox belongs to whoever is signed in, not to a role, so it is
/// registered once and reached from both home screens.
/// Chats belong to whoever is signed in, so the list is registered once.
class ChatsBinding extends Bindings {
  @override
  void dependencies() {
    if (!Get.isRegistered<ChatsController>()) {
      Get.put<ChatsController>(ChatsController());
    }
  }
}

class InboxBinding extends Bindings {
  @override
  void dependencies() {
    if (!Get.isRegistered<InboxController>()) {
      Get.put<InboxController>(InboxController(), permanent: true);
    }
  }
}

class AppRoutes {
  static const login = '/login';

  /// Before sign-in: which school. Nobody reaches the sign-in screen without
  /// a School ID the API has recognised.
  static const schoolId = '/school';

  /// After sign-in, for someone who is both a parent and a teacher here.
  static const chooseRole = '/choose-role';
  static const changePassword = '/change-password';

  /// A parent registering themselves. Not `register`, which is the
  /// teacher's attendance register and got the name first.
  static const registration = '/registration';
  static const parent = '/parent';
  static const teacher = '/teacher';
  static const register = '/teacher/register';
  static const inbox = '/messages';

  /// Chats with a child's teacher or the school office.
  static const chats = '/chats';
  static const timetable = '/timetable';
  static const stream = '/stream';
  static const teacherHomework = '/teacher/homework';
  static const roster = '/teacher/class';

  /// A teacher's own check-in, attendance and leave.
  static const myWork = '/teacher/my-work';

  /// Learning: subject → its chapters → a chapter's video, pages and
  /// activities. The subjects are the Learning tab.
  static const subjectChapters = '/learning/subject';
  static const activities = '/activities';
  static const activityPlay = '/activities/play';
  static const blocked = '/blocked';

  /// 2D & 3D Animation: subject → its videos → play.
  static const filmSubjects = '/films';
  static const filmVideos = '/films/videos';

  /// School events → one event's photos.
  static const gallery = '/gallery';
  static const galleryEvent = '/gallery/event';
}

class FilmSubjectsBinding extends Bindings {
  @override
  void dependencies() {
    final args = Get.arguments as Map<String, dynamic>? ?? const {};
    Get.put<SubjectsController>(
      SubjectsController(
        studentId: args['studentId'] as String?,
        childName: args['childName'] as String? ?? '',
      ),
    );
  }
}

class FilmVideosBinding extends Bindings {
  @override
  void dependencies() {
    final args = Get.arguments as Map<String, dynamic>? ?? const {};
    Get.put<FilmVideosController>(
      FilmVideosController(
        studentId: args['studentId'] as String?,
        subjectId: args['subjectId'] as String?,
        subjectName: args['subjectName'] as String? ?? 'Videos',
        art: args['art'] as String? ?? AppIcons.storybook,
      ),
    );
  }
}

class GalleryBinding extends Bindings {
  @override
  void dependencies() {
    final args = Get.arguments as Map<String, dynamic>? ?? const {};
    Get.put<GalleryController>(
      GalleryController(studentId: args['studentId'] as String?),
    );
  }
}

class GalleryEventBinding extends Bindings {
  @override
  void dependencies() {
    final args = Get.arguments as Map<String, dynamic>? ?? const {};
    Get.put<GalleryEventController>(
      GalleryEventController(
        studentId: args['studentId'] as String?,
        eventId: args['eventId'] as String?,
      ),
    );
  }
}

class ActivityListBinding extends Bindings {
  @override
  void dependencies() {
    final args = Get.arguments as Map<String, dynamic>? ?? const {};
    Get.put<ActivityListController>(
      ActivityListController(
        studentId: args['studentId'] as String?,
        // Absent when this is the whole shelf rather than one book.
        bookId: args['bookId'] as String?,
        bookName: args['bookName'] as String?,
        chapterId: args['chapterId'] as String?,
        type: args['type'] as String?,
      ),
    );
  }
}

/// A subject's chapters in Learning: the same controller as 2D & 3D, listing
/// every chapter rather than only the videos.
class SubjectChaptersBinding extends Bindings {
  @override
  void dependencies() {
    final args = Get.arguments as Map<String, dynamic>? ?? const {};
    Get.put<FilmVideosController>(
      FilmVideosController(
        studentId: args['studentId'] as String?,
        subjectId: args['subjectId'] as String?,
        subjectName: args['subjectName'] as String? ?? 'Learning',
        art: args['art'] as String? ?? AppIcons.storybook,
        learning: true,
      ),
    );
  }
}

/// Built fresh each time: an activity played twice is two attempts, and reusing
/// the controller would carry the first score into the second.
class ActivityPlayBinding extends Bindings {
  @override
  void dependencies() {
    final args = Get.arguments as Map<String, dynamic>? ?? const {};
    final studentId = args['studentId'] as String;
    Get.put<ActivityPlayController>(
      ActivityPlayController(
        activity: args['activity'] as ActivityDefinition,
        studentId: studentId,
        // Every book activity keeps the child's place, wherever it was opened.
        places: ActivityPlaces(studentId),
        startAt: args['startAt'] as SavedPlace?,
        onDone: args['onDone'] as void Function()?,
      ),
    );
  }
}

class RosterBinding extends Bindings {
  @override
  void dependencies() {
    final args = Get.arguments as Map<String, dynamic>? ?? const {};
    Get.put<RosterController>(
      RosterController(classroomId: args['classroomId'] as String?),
    );
  }
}

class TeacherHomeworkBinding extends Bindings {
  @override
  void dependencies() {
    final args = Get.arguments as Map<String, dynamic>? ?? const {};
    Get.put<TeacherHomeworkController>(
      TeacherHomeworkController(classroomId: args['classroomId'] as String?),
    );
  }
}

class StreamBinding extends Bindings {
  @override
  void dependencies() {
    final args = Get.arguments as Map<String, dynamic>? ?? const {};
    Get.put<ClassStreamController>(
      ClassStreamController(
        classroomId: args['classroomId'] as String?,
        // Parents read; only teachers write. Enforced server-side too — this
        // just keeps a button off a screen that would only be refused.
        canPost: args['canPost'] as bool? ?? false,
      ),
    );
  }
}

/// Built per visit rather than kept: a parent switching child needs a different
/// classroom's week, and a teacher's own week is a different endpoint entirely.
class TimetableBinding extends Bindings {
  @override
  void dependencies() {
    final args = Get.arguments as Map<String, dynamic>? ?? const {};
    Get.put<TimetableController>(
      TimetableController(
        classroomId: args['classroomId'] as String?,
        forTeacher: args['forTeacher'] as bool? ?? false,
      ),
    );
  }
}

final appPages = <GetPage<dynamic>>[
  GetPage<void>(
    name: AppRoutes.login,
    page: () => const LoginView(),
    binding: AuthBinding(),
  ),
  GetPage<void>(
    name: AppRoutes.changePassword,
    page: () => const ChangePasswordView(),
    binding: AuthBinding(),
  ),
  GetPage<void>(
    name: AppRoutes.schoolId,
    page: () => const SchoolIdView(),
    binding: AuthBinding(),
  ),
  GetPage<void>(
    name: AppRoutes.chooseRole,
    page: () => const ChooseRoleView(),
    binding: AuthBinding(),
  ),
  GetPage<void>(
    name: AppRoutes.registration,
    page: () => const RegistrationView(),
    // Its own controller rather than AuthController's: registering is not
    // signing in, and nothing here should be able to touch a session.
    binding: BindingsBuilder(() {
      Get.lazyPut<RegistrationController>(RegistrationController.new);
    }),
  ),
  GetPage<void>(
    name: AppRoutes.parent,
    page: () => const ParentHomeView(),
    binding: ParentBinding(),
  ),
  GetPage<void>(
    name: AppRoutes.teacher,
    page: () => const TeacherHomeView(),
    binding: TeacherBinding(),
  ),
  GetPage<void>(
    name: AppRoutes.register,
    page: () => const RegisterView(),
    binding: TeacherBinding(),
  ),
  GetPage<void>(
    name: AppRoutes.inbox,
    page: () => const InboxView(),
    binding: InboxBinding(),
  ),
  GetPage<void>(
    name: AppRoutes.chats,
    // A teacher's Chats opens with New chat; a parent's without it.
    page: () => ChatsView(
      teacher:
          Get.arguments is Map && (Get.arguments as Map)['teacher'] == true,
    ),
    binding: ChatsBinding(),
  ),
  GetPage<void>(
    name: AppRoutes.timetable,
    page: () => const TimetableView(),
    binding: TimetableBinding(),
  ),
  GetPage<void>(
    name: AppRoutes.stream,
    page: () => const StreamView(),
    binding: StreamBinding(),
  ),
  GetPage<void>(
    name: AppRoutes.teacherHomework,
    page: () => const TeacherHomeworkView(),
    binding: TeacherHomeworkBinding(),
  ),
  GetPage<void>(
    name: AppRoutes.roster,
    page: () => const RosterView(),
    binding: RosterBinding(),
  ),
  GetPage<void>(
    name: AppRoutes.myWork,
    page: () => const MyWorkView(),
    binding: BindingsBuilder(() {
      Get.put<MyWorkController>(MyWorkController());
    }),
  ),
  GetPage<void>(
    name: AppRoutes.subjectChapters,
    page: () => const SubjectChaptersView(),
    binding: SubjectChaptersBinding(),
  ),
  GetPage<void>(
    name: AppRoutes.activities,
    page: () => const ActivityListView(),
    binding: ActivityListBinding(),
  ),
  GetPage<void>(
    name: AppRoutes.activityPlay,
    page: () => const ActivityPlayView(),
    binding: ActivityPlayBinding(),
  ),
  GetPage<void>(
    name: AppRoutes.filmSubjects,
    page: () => const FilmSubjectsView(),
    binding: FilmSubjectsBinding(),
  ),
  GetPage<void>(
    name: AppRoutes.filmVideos,
    page: () => const FilmVideosView(),
    binding: FilmVideosBinding(),
  ),
  GetPage<void>(
    name: AppRoutes.gallery,
    page: () => const GalleryView(),
    binding: GalleryBinding(),
  ),
  GetPage<void>(
    name: AppRoutes.galleryEvent,
    page: () => GalleryEventView(
      title:
          (Get.arguments as Map<String, dynamic>?)?['eventName'] as String? ??
          'Photos',
    ),
    binding: GalleryEventBinding(),
  ),
  GetPage<void>(name: AppRoutes.blocked, page: () => const BlockedView()),
];
