"""add signature invitations + approval flow wiring

Tiga perubahan yang menyatukan alur pengajuan layanan dengan mesin
persetujuan berjenjang:

``signature_invitations``
    Undangan mengisi tanda tangan digital tanpa login. Dipakai ketika
    approver belum punya tanda tangan — email undangan membawa tautan
    sekali-pakai ke halaman publik.

``service_types.approval_flow_id``
    Alur persetujuan yang dipakai layanan tersebut. Bila diisi, pengajuan
    mengikuti tahap-tahap alur itu; bila kosong, tetap memakai satu
    verifikator tunggal seperti sebelumnya.

``service_requests.approval_request_id``
    Permintaan persetujuan pada mesin alur yang sedang berjalan untuk
    tiket ini.

Revision ID: f0c1d2e3a416
Revises: e7c0de000015
Create Date: 2026-12-20 09:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "f0c1d2e3a416"
down_revision: str | Sequence[str] | None = "e7c0de000015"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "signature_invitations",
        sa.Column("id", sa.UUID(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("tenant_id", sa.UUID(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("token", sa.String(length=80), nullable=False),
        sa.Column("owner_user_id", sa.UUID(), nullable=False),
        sa.Column(
            "label",
            sa.String(length=120),
            server_default=sa.text("'Tanda Tangan'"),
            nullable=False,
        ),
        sa.Column("signer_name", sa.String(length=150), nullable=True),
        sa.Column("signer_identifier", sa.String(length=50), nullable=True),
        sa.Column(
            "status",
            sa.String(length=20),
            server_default=sa.text("'pending'"),
            nullable=False,
        ),
        sa.Column(
            "context",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_signature_invitations")),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            name=op.f("fk_signature_invitations_tenant_id_tenants"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["owner_user_id"],
            ["users.id"],
            name=op.f("fk_signature_invitations_owner_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.UniqueConstraint("token", name=op.f("uq_signature_invitations_token")),
    )
    op.create_index(
        "ix_signature_invitations_tenant_id", "signature_invitations", ["tenant_id"], unique=False
    )
    op.create_index(
        "ix_signature_invitations_tenant_owner",
        "signature_invitations",
        ["tenant_id", "owner_user_id"],
        unique=False,
    )
    op.create_index(
        "ix_signature_invitations_tenant_status",
        "signature_invitations",
        ["tenant_id", "status"],
        unique=False,
    )

    op.add_column(
        "service_types",
        sa.Column("approval_flow_id", sa.UUID(), nullable=True),
    )
    op.create_foreign_key(
        "fk_service_types_approval_flow_id_approval_flows",
        "service_types",
        "approval_flows",
        ["approval_flow_id"],
        ["id"],
        ondelete="SET NULL",
    )

    op.add_column(
        "service_requests",
        sa.Column("approval_request_id", sa.UUID(), nullable=True),
    )
    op.create_foreign_key(
        "fk_service_requests_approval_request_id_approval_requests",
        "service_requests",
        "approval_requests",
        ["approval_request_id"],
        ["id"],
        ondelete="SET NULL",
    )


def downgrade() -> None:
    op.drop_constraint(
        "fk_service_requests_approval_request_id_approval_requests",
        "service_requests",
        type_="foreignkey",
    )
    op.drop_column("service_requests", "approval_request_id")

    op.drop_constraint(
        "fk_service_types_approval_flow_id_approval_flows",
        "service_types",
        type_="foreignkey",
    )
    op.drop_column("service_types", "approval_flow_id")

    op.drop_index("ix_signature_invitations_tenant_status", table_name="signature_invitations")
    op.drop_index("ix_signature_invitations_tenant_owner", table_name="signature_invitations")
    op.drop_index("ix_signature_invitations_tenant_id", table_name="signature_invitations")
    op.drop_table("signature_invitations")
