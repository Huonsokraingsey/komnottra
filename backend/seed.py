import json
from app.database import SessionLocal, Base, engine
from app.models.entities import User, Workspace, WorkspaceColumn, Receipt
from app.core.security import hash_password

def seed():
    print("🌱 Initializing and seeding Komnottra database...")
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()

    try:
        # Check if already seeded
        existing_ws = db.query(Workspace).filter(Workspace.name == "Komnottra · កំណត់ត្រា").first()
        if existing_ws:
            print("Database already contains Komnottra workspace. Skipping seed.")
            return

        password_hash = hash_password("komnottra2026")

        # 1. Create Workspace
        ws = Workspace(
            name="Komnottra · កំណត់ត្រា",
            base_currency="KHR",
            exchange_rate=4000.0,
            rate_mode="NBC_AUTO",
            flag_missing_tin=True,
            invite_code="KOM-7850",
            departments=json.dumps(["Administration", "Sales", "Engineering", "Operations"]),
            expense_codes=json.dumps(["Meals", "Transport", "Office supplies", "Utilities", "Other"]),
            projects=json.dumps(["GA-2026 General admin", "TRN-09 Staff training", "BD-2026 Business dev."]),
        )
        db.add(ws)
        db.flush()

        # 2. Default Columns
        default_columns = [
            ("date", "Date", True, True, 1),
            ("receiptNo", "Receipt no.", True, True, 2),
            ("payee", "Payee", True, True, 3),
            ("vendorTin", "Vendor TIN", True, False, 4),
            ("description", "Description", True, True, 5),
            ("claimant", "Claimant", True, True, 6),
            ("department", "Department", True, True, 7),
            ("project", "Project / budget line", True, False, 8),
            ("expenseCode", "Expense code", True, True, 9),
            ("paymentMethod", "Payment method", True, False, 10),
            ("currency", "Currency", True, True, 11),
            ("rate", "Rate", True, True, 12),
            ("amountExclVat", "Amount excl. VAT", True, True, 13),
            ("vat", "VAT", True, True, 14),
            ("total", "Total", True, True, 15),
            ("totalBaseEquiv", "Total (KHR equiv.)", True, True, 16),
            ("status", "Status", True, True, 17),
            ("approvedBy", "Approved by", True, False, 18),
        ]
        for key, label, is_vis, is_req, ord_num in default_columns:
            db.add(WorkspaceColumn(
                workspace_id=ws.id,
                key=key,
                label=label,
                is_visible=is_vis,
                is_required=is_req,
                order=ord_num,
            ))

        # 3. Create Users
        owner = User(
            email="sokseyhaboth09@gmail.com",
            name="Seyhaboth Sok",
            password_hash=password_hash,
            role="OWNER",
            department="Administration",
            workspace_id=ws.id,
        )
        db.add(owner)
        db.flush()
        ws.owner_id = owner.id

        # Demo account for judges/testing
        db.add(User(
            email="sokha@company.com",
            name="Sokha Chea",
            password_hash=password_hash,
            role="OWNER",
            department="Administration",
            workspace_id=ws.id,
        ))

        db.add(User(
            email="channary.lim@company.com",
            name="Channary Lim",
            password_hash=password_hash,
            role="MEMBER",
            department="Administration",
            workspace_id=ws.id,
        ))

        db.add(User(
            email="dara.kim@company.com",
            name="Dara Kim",
            password_hash=password_hash,
            role="MEMBER",
            department="Sales",
            workspace_id=ws.id,
        ))

        db.add(User(
            email="vannak.sok@company.com",
            name="Vannak Sok",
            password_hash=password_hash,
            role="MEMBER",
            department="Operations",
            workspace_id=ws.id,
        ))

        db.commit()
        print("✅ Database successfully seeded!")
        print(f"👤 Primary Owner: Seyhaboth Sok (sokseyhaboth09@gmail.com)")
        print(f"🏢 Workspace: Komnottra · កំណត់ត្រា (Invite: KOM-7850)")
        print(f"🔑 Password for all demo accounts: komnottra2026")

    except Exception as e:
        db.rollback()
        print(f"❌ Seeding error: {e}")
        raise
    finally:
        db.close()


if __name__ == "__main__":
    seed()
