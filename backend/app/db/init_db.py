import json

from sqlalchemy.orm import Session

from app.db.base import Base
from app.db.session import SessionLocal, engine
from app.api.routes_auth import hash_password
from app.models import AssessmentQuestion, ClassCohort, Course, LearningPath, LearningResource, StudentClassEnrollment, StudentProfile, TeacherCourseAuthorization, UserAccount
from app.schemas.student_profile import ProfileCreate
from app.core.config import settings
from app.services.generation_service import create_learning_path, create_learning_resources, generate_learning_package
from app.services.profile_service import build_dynamic_profile_insight, build_profile_summary


def _ensure_profile_user_id_column() -> None:
    from sqlalchemy import inspect, text

    inspector = inspect(engine)
    if "student_profiles" not in inspector.get_table_names():
        return
    columns = {column["name"] for column in inspector.get_columns("student_profiles")}
    if "user_id" in columns:
        return
    with engine.begin() as connection:
        connection.execute(text("ALTER TABLE student_profiles ADD COLUMN user_id INTEGER"))


def _ensure_teacher_message_resource_id_column() -> None:
    from sqlalchemy import inspect, text

    inspector = inspect(engine)
    if "teacher_messages" not in inspector.get_table_names():
        return
    columns = {column["name"] for column in inspector.get_columns("teacher_messages")}
    if "resource_id" in columns:
        return
    with engine.begin() as connection:
        connection.execute(text("ALTER TABLE teacher_messages ADD COLUMN resource_id INTEGER"))


def _ensure_update_timeline_json_column() -> None:
    from sqlalchemy import inspect, text

    inspector = inspect(engine)
    if "student_profiles" not in inspector.get_table_names():
        return
    columns = {column["name"] for column in inspector.get_columns("student_profiles")}
    if "update_timeline_json" in columns:
        return
    with engine.begin() as connection:
        connection.execute(text("ALTER TABLE student_profiles ADD COLUMN update_timeline_json TEXT DEFAULT '[]'"))


def _ensure_teacher_authorization_columns() -> None:
    from sqlalchemy import inspect, text

    inspector = inspect(engine)
    if "teacher_course_authorizations" not in inspector.get_table_names():
        return
    columns = {column["name"] for column in inspector.get_columns("teacher_course_authorizations")}
    with engine.begin() as connection:
        if "cohort_id" not in columns:
            connection.execute(text("ALTER TABLE teacher_course_authorizations ADD COLUMN cohort_id INTEGER"))
        if "authorization_role" not in columns:
            connection.execute(text("ALTER TABLE teacher_course_authorizations ADD COLUMN authorization_role VARCHAR(40) DEFAULT 'teacher'"))
        if "expires_at" not in columns:
            connection.execute(text("ALTER TABLE teacher_course_authorizations ADD COLUMN expires_at DATETIME"))


def _ensure_assessment_question_governance_columns() -> None:
    from sqlalchemy import inspect, text

    inspector = inspect(engine)
    if "assessment_questions" not in inspector.get_table_names():
        return
    columns = {column["name"] for column in inspector.get_columns("assessment_questions")}
    with engine.begin() as connection:
        if "test_cases_json" not in columns:
            connection.execute(text("ALTER TABLE assessment_questions ADD COLUMN test_cases_json TEXT DEFAULT '[]'"))
        if "exposure_count" not in columns:
            connection.execute(text("ALTER TABLE assessment_questions ADD COLUMN exposure_count INTEGER DEFAULT 0"))
        if "discrimination_index" not in columns:
            connection.execute(text("ALTER TABLE assessment_questions ADD COLUMN discrimination_index FLOAT DEFAULT 0"))
        if "reliability_score" not in columns:
            connection.execute(text("ALTER TABLE assessment_questions ADD COLUMN reliability_score FLOAT DEFAULT 0"))
        if "quality_status" not in columns:
            connection.execute(text("ALTER TABLE assessment_questions ADD COLUMN quality_status VARCHAR(40) DEFAULT 'normal'"))
        if "last_exposed_at" not in columns:
            connection.execute(text("ALTER TABLE assessment_questions ADD COLUMN last_exposed_at DATETIME"))


def init_db() -> None:
    Base.metadata.create_all(bind=engine)
    _ensure_profile_user_id_column()
    _ensure_teacher_message_resource_id_column()
    _ensure_update_timeline_json_column()
    _ensure_teacher_authorization_columns()
    _ensure_assessment_question_governance_columns()

    db = SessionLocal()
    try:
        seed_courses(db)
        seed_default_users(db)
        seed_class_cohorts(db)
        seed_teacher_authorizations(db)
        seed_assessment_questions(db)
        seed_demo_data(db)
        seed_student_enrollments(db)
        backfill_profile_user_ids(db)
        if not settings.skip_startup_maintenance:
            backfill_learning_packages(db)
            normalize_learning_packages(db)
    finally:
        db.close()

    from app.services.agent_workflow_service import agent_workflow_manager

    agent_workflow_manager.restore_persisted_tasks()


def seed_courses(db: Session) -> None:
    if db.query(Course).count() > 0:
        return

    db.add(
        Course(
            name="数据结构",
            description="面向高校本科的核心专业课程，覆盖线性结构、树、图、查找与排序等关键内容。",
        )
    )
    db.commit()


def seed_default_users(db: Session) -> None:
    defaults = [
        ("student01", "学生演示账号", "student"),
        ("teacher01", "教师演示账号", "teacher"),
        ("admin01", "管理员演示账号", "admin"),
    ]

    for username, display_name, role in defaults:
        exists = db.query(UserAccount).filter(UserAccount.username == username).first()
        if exists is not None:
            continue
        db.add(
            UserAccount(
                username=username,
                display_name=display_name,
                role=role,
                password_hash=hash_password("123456"),
            )
        )
    db.commit()


def seed_teacher_authorizations(db: Session) -> None:
    teacher = db.query(UserAccount).filter(UserAccount.username == "teacher01", UserAccount.role == "teacher").first()
    admin = db.query(UserAccount).filter(UserAccount.username == "admin01", UserAccount.role == "admin").first()
    if teacher is None:
        return
    for course in db.query(Course).all():
        cohort = db.query(ClassCohort).filter(ClassCohort.course_id == course.id).first()
        exists = (
            db.query(TeacherCourseAuthorization)
            .filter(
                TeacherCourseAuthorization.teacher_user_id == teacher.id,
                TeacherCourseAuthorization.course_id == course.id,
            )
            .first()
        )
        if exists is None:
            db.add(
                TeacherCourseAuthorization(
                    teacher_user_id=teacher.id,
                    course_id=course.id,
                    cohort_id=cohort.id if cohort else None,
                    class_scope="default",
                    authorization_role="teacher",
                    granted_by_user_id=admin.id if admin else None,
                )
            )
    db.commit()


def seed_class_cohorts(db: Session) -> None:
    for course in db.query(Course).all():
        exists = db.query(ClassCohort).filter(ClassCohort.course_id == course.id).first()
        if exists is None:
            db.add(
                ClassCohort(
                    course_id=course.id,
                    name=f"{course.name} 演示教学班",
                    class_code=f"course-{course.id}-demo",
                    description="用于比赛演示的默认教学班。",
                )
            )
    db.commit()


def seed_student_enrollments(db: Session) -> None:
    for profile in db.query(StudentProfile).all():
        cohort = db.query(ClassCohort).filter(ClassCohort.course_id == profile.course_id).first()
        if cohort is None:
            continue
        exists = (
            db.query(StudentClassEnrollment)
            .filter(StudentClassEnrollment.profile_id == profile.id, StudentClassEnrollment.cohort_id == cohort.id)
            .first()
        )
        if exists is None:
            db.add(StudentClassEnrollment(profile_id=profile.id, cohort_id=cohort.id))
    db.commit()


def seed_assessment_questions(db: Session) -> None:
    course = db.query(Course).first()
    if course is None:
        return
    objective_questions = [
        ("二叉树遍历", "基础", "single_choice", "理解", "ds-tree-traversal-basic-1", "二叉树的先序遍历访问顺序是？\nA. 根结点、左子树、右子树\nB. 左子树、根结点、右子树\nC. 左子树、右子树、根结点\nD. 右子树、根结点、左子树", "A", "先序遍历遵循根-左-右。"),
        ("二叉树遍历", "基础", "single_choice", "理解", "ds-tree-traversal-basic-2", "二叉搜索树中序遍历得到的序列通常具有什么特征？\nA. 层次有序\nB. 递减或随机\nC. 非递减有序\nD. 与插入顺序一致", "C", "二叉搜索树中序遍历会按键值非递减输出。"),
        ("二叉树遍历", "进阶", "single_choice", "应用", "ds-tree-traversal-medium-1", "已知一棵二叉树的前序和中序遍历序列，通常可以唯一确定什么？\nA. 一棵二叉树\nB. 多棵二叉树\nC. 只能确定根结点\nD. 只能确定叶子结点", "A", "前序确定根，中序划分左右子树，可递归还原。"),
        ("二叉树遍历", "迁移", "single_choice", "迁移", "ds-tree-traversal-transfer-1", "在非递归中序遍历中，栈主要用于保存什么？\nA. 已访问过的叶子结点\nB. 尚未处理右子树的祖先结点\nC. 树的高度\nD. 结点总数", "B", "栈模拟递归调用链，保存回溯路径。"),
        ("图最短路径", "基础", "single_choice", "理解", "ds-graph-shortest-basic-1", "Dijkstra 算法通常适用于哪类图？\nA. 含负权边的图\nB. 所有边权非负的图\nC. 只包含树边的图\nD. 只能是无向无权图", "B", "Dijkstra 的贪心选择依赖边权非负。"),
        ("图最短路径", "基础", "single_choice", "理解", "ds-graph-shortest-basic-2", "在无权图中求单源最短路径，最常用的算法是？\nA. BFS\nB. DFS\nC. 快速排序\nD. Kruskal", "A", "无权图每条边代价相同，BFS 层次扩展得到最短边数。"),
        ("图最短路径", "进阶", "single_choice", "应用", "ds-graph-shortest-medium-1", "当图中存在负权边但不存在负权环时，应优先考虑哪种单源最短路径算法？\nA. Dijkstra\nB. Bellman-Ford\nC. Prim\nD. 二分查找", "B", "Bellman-Ford 能处理负权边并检测负权环。"),
        ("图最短路径", "迁移", "single_choice", "迁移", "ds-graph-shortest-transfer-1", "导航系统频繁查询多点之间最短路径时，哪种设计更合理？\nA. 每次从零开始手算\nB. 结合预处理、缓存或多源最短路径策略\nC. 只使用冒泡排序\nD. 删除所有边权", "B", "高频查询场景需要工程化优化，如预处理与缓存。"),
        ("排序复杂度", "基础", "single_choice", "理解", "ds-sort-complexity-basic-1", "快速排序平均时间复杂度通常是？\nA. O(n)\nB. O(n log n)\nC. O(n² log n)\nD. O(log n)", "B", "快速排序平均分治深度约 log n，每层处理 n 个元素。"),
        ("排序复杂度", "基础", "single_choice", "理解", "ds-sort-complexity-basic-2", "稳定排序的含义是？\nA. 排序后不会占用额外空间\nB. 相等关键字元素的相对次序不变\nC. 时间复杂度固定为 O(n)\nD. 只能处理整数", "B", "稳定性关注相等元素排序前后的相对顺序。"),
        ("排序复杂度", "进阶", "single_choice", "应用", "ds-sort-complexity-medium-1", "若数据基本有序，插入排序通常表现较好的原因是？\nA. 比较和移动次数较少\nB. 不需要任何比较\nC. 一定优于所有排序\nD. 会自动变成堆排序", "A", "基本有序时插入排序内层移动距离短。"),
        ("排序复杂度", "迁移", "single_choice", "迁移", "ds-sort-complexity-transfer-1", "需要在大量数据中持续取出最大值，优先考虑的数据结构是？\nA. 栈\nB. 队列\nC. 堆\nD. 邻接矩阵", "C", "堆能高效维护最大/最小元素。"),
        ("栈和队列", "基础", "single_choice", "理解", "ds-stack-queue-basic-1", "栈的典型访问规则是？\nA. 先进先出\nB. 后进先出\nC. 随机访问\nD. 按权重访问", "B", "栈是 LIFO 结构。"),
        ("栈和队列", "基础", "single_choice", "理解", "ds-stack-queue-basic-2", "队列的典型访问规则是？\nA. 后进先出\nB. 先进先出\nC. 按值排序\nD. 只允许删除中间元素", "B", "队列是 FIFO 结构。"),
        ("栈和队列", "进阶", "single_choice", "应用", "ds-stack-queue-medium-1", "表达式括号匹配通常使用哪种数据结构最合适？\nA. 栈\nB. 队列\nC. 图\nD. 散列表", "A", "最近打开的括号应最先匹配，符合栈的后进先出。"),
        ("栈和队列", "迁移", "single_choice", "迁移", "ds-stack-queue-transfer-1", "任务调度中按提交先后依次处理任务，最贴近哪种结构？\nA. 栈\nB. 队列\nC. 二叉树\nD. 堆外存储", "B", "先提交先处理是典型 FIFO 队列场景。"),
    ]
    for index, (point, difficulty, question_type, cognitive_level, group, prompt, answer, rubric) in enumerate(objective_questions, start=1):
        exists = (
            db.query(AssessmentQuestion)
            .filter(AssessmentQuestion.course_id == course.id, AssessmentQuestion.equivalent_group == group)
            .first()
        )
        if exists is not None:
            continue
        db.add(
            AssessmentQuestion(
                course_id=course.id,
                knowledge_point=point,
                difficulty=difficulty,
                cognitive_level=cognitive_level,
                question_type=question_type,
                equivalent_group=group,
                version="open-pattern-v1",
                prompt=prompt,
                standard_answer=answer,
                rubric=f"客观题自动判分。解析：{rubric}",
                discrimination_index=0.32 if difficulty == "基础" else 0.41,
                reliability_score=0.86,
                quality_status="normal",
            )
        )
    db.commit()


def seed_demo_data(db: Session) -> None:
    if db.query(StudentProfile).count() > 0:
        return

    course = db.query(Course).first()
    if course is None:
        return

    payload = ProfileCreate(
        course_id=course.id,
        learning_goal="准备期末考试并提升编程面试信心",
        foundation_level="intermediate",
        weak_points="二叉树遍历、图最短路径、排序复杂度分析",
        learning_preference="例题驱动与可视化讲解",
        weekly_hours=8,
        common_mistakes="混淆递归边界条件、误解时间复杂度",
        coding_ability="基础到中级",
        major="软件工程",
        grade="大三",
        cognitive_style="结构化与例题驱动",
        attention_span="30-40分钟",
        preferred_modality="文字+图解",
        practice_preference="渐进式练习",
        self_regulation_level="medium",
        emotion_risk="low",
        current_focus="二叉树遍历与图论练习",
    )
    dynamic_insight, recommended_actions, risk_alerts, mastery_snapshot, behavior_summary = build_dynamic_profile_insight(payload)

    profile = StudentProfile(
        **payload.model_dump(),
        mastery_snapshot_json=mastery_snapshot,
        behavior_summary_json=behavior_summary,
        dynamic_insight=dynamic_insight,
        recommended_actions_json=json.dumps(recommended_actions, ensure_ascii=False),
        risk_alerts_json=json.dumps(risk_alerts, ensure_ascii=False),
        profile_summary=build_profile_summary(payload),
    )
    db.add(profile)
    db.commit()
    db.refresh(profile)

    db.commit()
    db.refresh(profile)
    generate_learning_package(db, profile)


def backfill_profile_user_ids(db: Session) -> None:
    student = db.query(UserAccount).filter(UserAccount.username == "student01").first()
    if student is None:
        return
    profiles = db.query(StudentProfile).filter(StudentProfile.user_id.is_(None)).all()
    if not profiles:
        return
    for profile in profiles:
        profile.user_id = student.id
    db.commit()


def backfill_learning_packages(db: Session) -> None:
    profiles = db.query(StudentProfile).all()
    for profile in profiles:
        has_path = db.query(LearningPath).filter(LearningPath.profile_id == profile.id).first() is not None
        resource_count = db.query(LearningResource).filter(LearningResource.profile_id == profile.id).count()
        if not has_path:
            create_learning_path(db, profile)
        if resource_count < 5:
            create_learning_resources(db, profile)


def normalize_learning_packages(db: Session) -> None:
    profiles = db.query(StudentProfile).all()
    for profile in profiles:
        normalize_paths(db, profile.id)
        normalize_resources(db, profile.id)


def normalize_paths(db: Session, profile_id: int) -> None:
    paths = (
        db.query(LearningPath)
        .filter(LearningPath.profile_id == profile_id)
        .order_by(LearningPath.id.asc())
        .all()
    )
    if len(paths) <= 1:
        return

    keep = paths[-1]
    for path in paths:
        if path.id != keep.id:
            db.delete(path)
    db.commit()


def normalize_resources(db: Session, profile_id: int) -> None:
    resources = (
        db.query(LearningResource)
        .filter(LearningResource.profile_id == profile_id)
        .order_by(LearningResource.id.desc())
        .all()
    )
    seen_types: set[str] = set()
    for resource in resources:
        if resource.resource_type in seen_types:
            db.delete(resource)
        else:
            seen_types.add(resource.resource_type)
    db.commit()
