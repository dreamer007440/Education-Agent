import unittest
from datetime import datetime, timedelta
from pathlib import Path
import sys
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.models import StudentProfile, TeacherCourseAuthorization, UserAccount
from app.services.access_control import ensure_profile_access


class FakeQuery:
    def __init__(self, items):
        self.items = items

    def filter(self, *args):
        return self

    def first(self):
        return self.items[0] if self.items else None

    def all(self):
        return self.items


class FakeDb:
    def __init__(self, profile, auth_exists, authorization=None):
        self.profile = profile
        self.auth_exists = auth_exists
        self.authorization = authorization
        self.added = []
        self.committed = False

    def query(self, model):
        if model is StudentProfile:
            return FakeQuery([self.profile])
        if model is TeacherCourseAuthorization:
            authorization = self.authorization or SimpleNamespace(expires_at=None, cohort_id=None)
            return FakeQuery([authorization] if self.auth_exists else [])
        return FakeQuery([])

    def add(self, record):
        self.added.append(record)

    def commit(self):
        self.committed = True

    def rollback(self):
        self.committed = False


class AccessControlTest(unittest.TestCase):
    def test_teacher_without_course_authorization_is_denied(self):
        profile = StudentProfile(id=1, user_id=10, course_id=99, learning_goal="目标", foundation_level="基础", weak_points="二叉树", learning_preference="讲练", common_mistakes="递归", coding_ability="基础", profile_summary="摘要")
        teacher = UserAccount(id=2, username="teacher-x", display_name="教师", role="teacher", password_hash="x")
        with self.assertRaises(Exception):
            ensure_profile_access(FakeDb(profile, auth_exists=False), 1, teacher)

    def test_teacher_with_course_authorization_can_access(self):
        profile = StudentProfile(id=1, user_id=10, course_id=99, learning_goal="目标", foundation_level="基础", weak_points="二叉树", learning_preference="讲练", common_mistakes="递归", coding_ability="基础", profile_summary="摘要")
        teacher = UserAccount(id=2, username="teacher-x", display_name="教师", role="teacher", password_hash="x")
        result = ensure_profile_access(FakeDb(profile, auth_exists=True), 1, teacher)
        self.assertEqual(result.id, 1)

    def test_expired_teacher_authorization_is_denied(self):
        profile = StudentProfile(id=1, user_id=10, course_id=99, learning_goal="目标", foundation_level="基础", weak_points="树", learning_preference="讲练", common_mistakes="递归", coding_ability="基础", profile_summary="摘要")
        teacher = UserAccount(id=2, username="teacher-x", display_name="教师", role="teacher", password_hash="x")
        expired = SimpleNamespace(expires_at=datetime.utcnow() - timedelta(days=1), cohort_id=None)
        with self.assertRaises(Exception):
            ensure_profile_access(FakeDb(profile, auth_exists=True, authorization=expired), 1, teacher)

    def test_student_cannot_access_other_bound_profile(self):
        profile = StudentProfile(id=1, user_id=10, course_id=99, learning_goal="目标", foundation_level="基础", weak_points="树", learning_preference="讲练", common_mistakes="递归", coding_ability="基础", profile_summary="摘要")
        student = UserAccount(id=11, username="student-x", display_name="学生", role="student", password_hash="x")
        with self.assertRaises(Exception):
            ensure_profile_access(FakeDb(profile, auth_exists=False), 1, student)

    def test_admin_can_access_any_profile(self):
        profile = StudentProfile(id=1, user_id=10, course_id=99, learning_goal="目标", foundation_level="基础", weak_points="树", learning_preference="讲练", common_mistakes="递归", coding_ability="基础", profile_summary="摘要")
        admin = UserAccount(id=99, username="admin-x", display_name="管理员", role="admin", password_hash="x")
        result = ensure_profile_access(FakeDb(profile, auth_exists=False), 1, admin)
        self.assertEqual(result.id, 1)


if __name__ == "__main__":
    unittest.main()
