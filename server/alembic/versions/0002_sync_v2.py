"""sync v2 fields: updated_at, deleted_at, version, client_uid

Revision ID: 0002_sync_v2
Revises: 0001_baseline
Create Date: 2027-01-02
"""
from alembic import op
import sqlalchemy as sa

revision = "0002_sync_v2"
down_revision = "0001_baseline"
branch_labels = None
depends_on = None

SYNC_TABLES = ["tasks", "inbox_items", "pantry_items", "shopping_items", "recipes"]
TABLES_WITH_CREATED_AT = ["tasks", "inbox_items", "shopping_items", "recipes"]


def upgrade():
    for table in TABLES_WITH_CREATED_AT:
        op.add_column(table, sa.Column("updated_at", sa.DateTime(), nullable=True))
        op.execute(
            f"UPDATE {table} SET updated_at = COALESCE(created_at, CURRENT_TIMESTAMP) "
            "WHERE updated_at IS NULL"
        )

    for table in SYNC_TABLES:
        op.add_column(table, sa.Column("deleted_at", sa.DateTime(), nullable=True))
        op.add_column(table, sa.Column("version", sa.Integer(), nullable=False, server_default="1"))
        op.add_column(table, sa.Column("client_uid", sa.String(), nullable=True))
        op.execute(
            f"UPDATE {table} SET updated_at = COALESCE(updated_at, CURRENT_TIMESTAMP) "
            "WHERE updated_at IS NULL"
        )
        op.create_index(f"ix_{table}_deleted_at", table, ["deleted_at"], unique=False)
        op.create_index(f"ix_{table}_user_updated", table, ["user_id", "updated_at"], unique=False)
        op.create_index(
            f"ux_{table}_user_client_uid",
            table,
            ["user_id", "client_uid"],
            unique=True,
        )

    op.execute(
        "UPDATE tasks SET deleted_at = COALESCE(updated_at, CURRENT_TIMESTAMP) "
        "WHERE removed = 1 AND deleted_at IS NULL"
    )


def downgrade():
    for table in SYNC_TABLES:
        op.drop_index(f"ux_{table}_user_client_uid", table_name=table)
        op.drop_index(f"ix_{table}_user_updated", table_name=table)
        op.drop_index(f"ix_{table}_deleted_at", table_name=table)
        with op.batch_alter_table(table) as batch:
            batch.drop_column("client_uid")
            batch.drop_column("version")
            batch.drop_column("deleted_at")
    for table in TABLES_WITH_CREATED_AT:
        with op.batch_alter_table(table) as batch:
            batch.drop_column("updated_at")
