"""Seeder inventaris bahan & alat untuk tenant yang sudah punya lab terisi.

Mengisi katalog aset, lokasi penyimpanan per laboratorium, unit fisik untuk
alat jangka panjang, serta stok dan ledger mutasi untuk bahan habis pakai.

Pemakaian::

    PYTHONPATH=. .venv/bin/python -m app.seeds.asset_inventory_seed --tenant fst-uinsa

Seeder bersifat idempoten: kategori, lokasi, item, unit, dan stok yang sudah
ada dilewati, sehingga aman dijalankan berulang kali.
"""

import argparse
import asyncio
import re
import uuid
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import async_session_maker
from app.modules.assets.models import (
    AssetCategory,
    AssetItem,
    AssetStock,
    AssetStockLog,
    AssetUnit,
    StorageLocation,
)
from app.modules.org_units.models import OrgUnit
from app.modules.rooms.models import Room
from app.modules.tenants.models import Tenant
from app.modules.users.models import TenantMember, User

DEFAULT_TENANT_SLUG = "fst-uinsa"


# --------------------------------------------------------------------- types


@dataclass(frozen=True)
class Consumable:
    """Bahan habis pakai: dilacak per kuantitas, bukan per unit."""

    name: str
    unit_name: str
    quantity: Decimal
    min_stock_threshold: Decimal | None = None
    brand: str | None = None
    description: str | None = None


@dataclass(frozen=True)
class Equipment:
    """Alat jangka panjang: dilacak per unit fisik (kode aset, nomor seri)."""

    name: str
    brand: str | None = None
    model: str | None = None
    quantity: int = 1
    purchase_price: Decimal | None = None
    supplier: str | None = None
    funding_source: str | None = "DIPA 2025"
    useful_life_years: int | None = 8
    description: str | None = None
    is_loanable: bool = True


@dataclass(frozen=True)
class Profile:
    """Paket inventaris untuk satu kelompok laboratorium."""

    key: str
    label: str
    consumables: tuple[Consumable, ...]
    equipment: tuple[Equipment, ...]
    computer_units: int = 4
    extra_lab_equipment: tuple[Equipment, ...] = field(default_factory=tuple)


# -------------------------------------------------------------- profil lab

BIO_PROFILE = Profile(
    key="biologi",
    label="Biologi",
    consumables=(
        Consumable("Sarung Tangan Lateks", "box", Decimal("6"), Decimal("2")),
        Consumable("Sarung Tangan Nitril", "box", Decimal("4"), Decimal("2")),
        Consumable("Masker Medis 3 Lapis", "box", Decimal("4"), Decimal("2")),
        Consumable("Alkohol 70%", "botol", Decimal("8"), Decimal("3")),
        Consumable("Kaca Petri 90 mm Steril", "pack", Decimal("5"), Decimal("2")),
        Consumable("Pipet Tetes Steril", "box", Decimal("3"), Decimal("1")),
        Consumable("Kain Kasa Steril", "pack", Decimal("4"), Decimal("2")),
        Consumable("Parafilm", "roll", Decimal("2"), Decimal("1")),
        Consumable("Larutan Buffer PBS pH 7.4", "botol", Decimal("4"), Decimal("2")),
        Consumable("Kertas pH Universal", "roll", Decimal("2"), Decimal("1")),
        Consumable("Tisu Lab", "roll", Decimal("5"), Decimal("2")),
        Consumable("Botol Sample Plastik 500 ml", "pcs", Decimal("20"), Decimal("10")),
    ),
    equipment=(
        Equipment(
            "Mikroskop Trinokular",
            brand="Olympus",
            model="CX23",
            quantity=8,
            purchase_price=Decimal("45000000"),
            supplier="PT Digma Solusindo",
            useful_life_years=8,
        ),
        Equipment(
            "Mikroskop Monokuler",
            brand="Nikon",
            model="Eclipse E100",
            quantity=10,
            purchase_price=Decimal("12000000"),
            supplier="PT Digma Solusindo",
            useful_life_years=8,
        ),
        Equipment(
            "Autoclave 30 L",
            brand="Hirayama",
            model="HVT-30",
            quantity=4,
            purchase_price=Decimal("8500000"),
            supplier="PT Alfamedia Medika",
            useful_life_years=10,
        ),
        Equipment(
            "Incubator 37 C",
            brand="Memmert",
            model="INO30",
            quantity=4,
            purchase_price=Decimal("28000000"),
            supplier="PT Digma Solusindo",
            useful_life_years=10,
        ),
        Equipment(
            "Centrifuge Benchtop 4 x 400 ml",
            brand="Eppendorf",
            model="5810 R",
            quantity=3,
            purchase_price=Decimal("52000000"),
            supplier="PT Digma Solusindo",
            useful_life_years=10,
        ),
        Equipment(
            "Water Bath Digital",
            brand="IKA",
            model="HBR 4 digital",
            quantity=4,
            purchase_price=Decimal("6500000"),
            supplier="PT Digma Solusindo",
            useful_life_years=8,
        ),
        Equipment(
            "Spektrofotometer UV-Vis",
            brand="Shimadzu",
            model="UV-1800",
            quantity=2,
            purchase_price=Decimal("35000000"),
            supplier="PT Shimadzu Indonesia",
            useful_life_years=10,
        ),
        Equipment(
            "Freezer -20 C 250 L",
            brand="Thermo Scientific",
            model="TSX Ultra-Low",
            quantity=2,
            purchase_price=Decimal("31000000"),
            supplier="PT Thermindo",
            useful_life_years=10,
        ),
        Equipment(
            "Kulkas Pendingin 250 L",
            brand="Sanyo",
            model="SRA-250",
            quantity=2,
            purchase_price=Decimal("9500000"),
            supplier="PT Electroworld",
            useful_life_years=10,
        ),
        Equipment(
            "Hot Plate Magnetic Stirrer",
            brand="IKA",
            model="HCT",
            quantity=4,
            purchase_price=Decimal("4500000"),
            supplier="PT Digma Solusindo",
            useful_life_years=8,
        ),
        Equipment(
            "Laminar Flow Cabinet",
            brand="Biohazard",
            model="BSC-1300 II A2",
            quantity=2,
            purchase_price=Decimal("42000000"),
            supplier="PT Alfamedia Medika",
            useful_life_years=10,
        ),
        Equipment(
            "Timbangan Digital 0.01 g",
            brand="Ohaus",
            model="SHX 2500",
            quantity=3,
            purchase_price=Decimal("7500000"),
            supplier="PT Digma Solusindo",
            useful_life_years=8,
        ),
    ),
    computer_units=6,
)

KIMIA_PROFILE = Profile(
    key="kimia",
    label="Kimia",
    consumables=(
        Consumable("Asam Sulfat 98%", "botol", Decimal("2"), Decimal("1"), description="Reagen anorganik"),
        Consumable("Asam Nitrat 65%", "botol", Decimal("2"), Decimal("1")),
        Consumable("Natrium Hidroksida Pellet", "botol", Decimal("3"), Decimal("1")),
        Consumable("Etanol 96%", "botol", Decimal("5"), Decimal("2")),
        Consumable("Aquadest", "galon", Decimal("6"), Decimal("2")),
        Consumable("Kertas Filter pH", "roll", Decimal("2"), Decimal("1")),
        Consumable("Pipet Volumetrik 10 ml", "pcs", Decimal("6"), Decimal("2")),
        Consumable("Pipet Volumetrik 25 ml", "pcs", Decimal("6"), Decimal("2")),
        Consumable("Gelas Erlenmeyer 250 ml", "pcs", Decimal("12"), Decimal("6")),
        Consumable("Labu Erlenmeyer 500 ml", "pcs", Decimal("10"), Decimal("4")),
        Consumable("Gelas Ukur 100 ml", "pcs", Decimal("8"), Decimal("4")),
        Consumable("Sarung Tangan Nitril", "box", Decimal("4"), Decimal("2")),
        Consumable("Alkohol 70%", "botol", Decimal("6"), Decimal("2")),
    ),
    equipment=(
        Equipment(
            "Magnetic Stirrer",
            brand="IKA",
            model="C-MAG HS 7",
            quantity=6,
            purchase_price=Decimal("6800000"),
            supplier="PT Digma Solusindo",
            useful_life_years=8,
        ),
        Equipment(
            "Hot Plate Stirrer",
            brand="IKA",
            model="C-MAG HS 7",
            quantity=5,
            purchase_price=Decimal("7200000"),
            supplier="PT Digma Solusindo",
            useful_life_years=8,
        ),
        Equipment(
            "Neraca Analitik 220 g",
            brand="Ohaus",
            model="Pioneer PX224",
            quantity=3,
            purchase_price=Decimal("22400000"),
            supplier="PT Digma Solusindo",
            useful_life_years=10,
        ),
        Equipment(
            "pH Meter Benchtop",
            brand="Mettler Toledo",
            model="S220",
            quantity=3,
            purchase_price=Decimal("18000000"),
            supplier="PT Digma Solusindo",
            useful_life_years=8,
        ),
        Equipment(
            "Conductivity Meter",
            brand="Hanna Instruments",
            model="HI5321",
            quantity=2,
            purchase_price=Decimal("9000000"),
            supplier="PT Digma Solusindo",
            useful_life_years=8,
        ),
        Equipment(
            "Spektrofotometer UV-Vis",
            brand="Shimadzu",
            model="UV-1800",
            quantity=2,
            purchase_price=Decimal("35000000"),
            supplier="PT Shimadzu Indonesia",
            useful_life_years=10,
        ),
        Equipment(
            "Oven Laboratorium 30 L",
            brand="Memmert",
            model="UF 30",
            quantity=2,
            purchase_price=Decimal("25000000"),
            supplier="PT Digma Solusindo",
            useful_life_years=10,
        ),
        Equipment(
            "Fume Hood 1500 mm",
            brand="PT Alat Lab Nusantara",
            model="FH-1500 SS",
            quantity=2,
            purchase_price=Decimal("60000000"),
            supplier="Kontraktor Alat Laboratorium",
            useful_life_years=15,
            description="Lemari asam ventilasi untuk penanganan asam kuat",
        ),
        Equipment(
            "Autoclave 30 L",
            brand="Hirayama",
            model="HVT-30",
            quantity=2,
            purchase_price=Decimal("8500000"),
            supplier="PT Alfamedia Medika",
            useful_life_years=10,
        ),
        Equipment(
            "Water Bath Digital",
            brand="IKA",
            model="HBR 4 digital",
            quantity=3,
            purchase_price=Decimal("6500000"),
            supplier="PT Digma Solusindo",
            useful_life_years=8,
        ),
        Equipment(
            "Rotary Evaporator",
            brand="Heidolph",
            model="Hei-VAP Advantage",
            quantity=1,
            purchase_price=Decimal("78000000"),
            supplier="PT Digma Solusindo",
            useful_life_years=10,
        ),
        Equipment(
            "Timbangan Digital 0.01 g",
            brand="Ohaus",
            model="SHX 2500",
            quantity=3,
            purchase_price=Decimal("7500000"),
            supplier="PT Digma Solusindo",
            useful_life_years=8,
        ),
    ),
    computer_units=4,
)

MIKROBIOLOGI_PROFILE = Profile(
    key="mikrobiologi",
    label="Mikrobiologi",
    consumables=(
        Consumable("Media Nutrient Broth M207", "botol", Decimal("6"), Decimal("2")),
        Consumable("Media Tryptic Soy Agar", "botol", Decimal("6"), Decimal("2")),
        Consumable("Media Potato Dextrose Agar", "botol", Decimal("4"), Decimal("2")),
        Consumable("Gram staining Kit", "set", Decimal("2"), Decimal("1")),
        Consumable("Minyak Imersi 100 ml", "botol", Decimal("4"), Decimal("2")),
        Consumable("Swab Steril", "box", Decimal("4"), Decimal("2")),
        Consumable("Kain Kasa Steril", "pack", Decimal("4"), Decimal("2")),
        Consumable("Alkohol 70%", "botol", Decimal("8"), Decimal("3")),
        Consumable("Sarung Tangan Lateks", "box", Decimal("6"), Decimal("2")),
        Consumable("Kaca Petri 90 mm Steril", "pack", Decimal("6"), Decimal("2")),
        Consumable("Agar Nutrient", "botol", Decimal("4"), Decimal("2")),
        Consumable("Larutan Antibiotik", "botol", Decimal("2"), Decimal("1")),
    ),
    equipment=(
        Equipment(
            "Laminar Flow Cabinet",
            brand="Biohazard",
            model="BSC-1300 II A2",
            quantity=3,
            purchase_price=Decimal("42000000"),
            supplier="PT Alfamedia Medika",
            useful_life_years=10,
        ),
        Equipment(
            "Biosafety Cabinet Class II A2",
            brand="ESCO",
            model="A2-1200",
            quantity=2,
            purchase_price=Decimal("95000000"),
            supplier="PT Alfamedia Medika",
            useful_life_years=12,
        ),
        Equipment(
            "Incubator Shaker 37 C",
            brand="Memmert",
            model="IN30",
            quantity=2,
            purchase_price=Decimal("48000000"),
            supplier="PT Digma Solusindo",
            useful_life_years=10,
        ),
        Equipment(
            "Autoclave 30 L",
            brand="Hirayama",
            model="HVT-30",
            quantity=3,
            purchase_price=Decimal("8500000"),
            supplier="PT Alfamedia Medika",
            useful_life_years=10,
        ),
        Equipment(
            "Centrifuge Benchtop 4 x 400 ml",
            brand="Eppendorf",
            model="5810 R",
            quantity=2,
            purchase_price=Decimal("52000000"),
            supplier="PT Digma Solusindo",
            useful_life_years=10,
        ),
        Equipment(
            "Mikroskop Trinokular",
            brand="Olympus",
            model="CX23",
            quantity=4,
            purchase_price=Decimal("45000000"),
            supplier="PT Digma Solusindo",
            useful_life_years=8,
        ),
        Equipment(
            "Colony Counter",
            brand="Hirayama",
            model="HC-150",
            quantity=2,
            purchase_price=Decimal("12000000"),
            supplier="PT Alfamedia Medika",
            useful_life_years=10,
        ),
        Equipment(
            "Vortex Mixer",
            brand="IKA",
            model="Vortex 3",
            quantity=4,
            purchase_price=Decimal("3500000"),
            supplier="PT Digma Solusindo",
            useful_life_years=6,
        ),
        Equipment(
            "Freezer -20 C 250 L",
            brand="Thermo Scientific",
            model="TSX Ultra-Low",
            quantity=1,
            purchase_price=Decimal("31000000"),
            supplier="PT Thermindo",
            useful_life_years=10,
        ),
        Equipment(
            "Spektrofotometer UV-Vis",
            brand="Shimadzu",
            model="UV-1800",
            quantity=1,
            purchase_price=Decimal("35000000"),
            supplier="PT Shimadzu Indonesia",
            useful_life_years=10,
        ),
    ),
    computer_units=4,
)

KELAUTAN_PROFILE = Profile(
    key="kelautan",
    label="Kelautan & Rossoan",
    consumables=(
        Consumable("Formalin 40%", "botol", Decimal("4"), Decimal("2")),
        Consumable("Larutan Fiksatif Bouin", "botol", Decimal("2"), Decimal("1")),
        Consumable("Alkohol 70%", "botol", Decimal("8"), Decimal("3")),
        Consumable("Sarung Tangan Lateks", "box", Decimal("6"), Decimal("2")),
        Consumable("Botol Sample HDPE 500 ml", "pcs", Decimal("24"), Decimal("12")),
        Consumable("Botol Winkler 300 ml", "pcs", Decimal("12"), Decimal("6")),
        Consumable("Preservatif Formalin 10%", "botol", Decimal("4"), Decimal("2")),
        Consumable("Kertas pH Universal", "roll", Decimal("3"), Decimal("1")),
        Consumable("Kain Kasa Steril", "pack", Decimal("3"), Decimal("1")),
        Consumable("Sarung Tangan Nitril", "box", Decimal("4"), Decimal("2")),
        Consumable("Tissue Sampling Kit", "set", Decimal("2"), Decimal("1")),
    ),
    equipment=(
        Equipment(
            "CTD Rosette 6 S_dir",
            brand="Sea-Bird",
            model="SBE 911plus",
            quantity=1,
            purchase_price=Decimal("480000000"),
            supplier="PT Oceanographic Indonesia",
            useful_life_years=12,
            description="Instrumen pengukur suhu, salinitas, dan oksigen terlarut",
        ),
        Equipment(
            "Multiparameter Water Quality Meter",
            brand="Hanna Instruments",
            model="HI9829",
            quantity=2,
            purchase_price=Decimal("78000000"),
            supplier="PT Digma Solusindo",
            useful_life_years=8,
        ),
        Equipment(
            "Turbidimeter Portable",
            brand="Hanna Instruments",
            model="HI96801",
            quantity=2,
            purchase_price=Decimal("15000000"),
            supplier="PT Digma Solusindo",
            useful_life_years=8,
        ),
        Equipment(
            "Refraktometer Salinity",
            brand="Atago",
            model="master-EF",
            quantity=3,
            purchase_price=Decimal("6500000"),
            supplier="PT Digma Solusindo",
            useful_life_years=6,
        ),
        Equipment(
            "Microskop Binokular",
            brand="Olympus",
            model="SZ61",
            quantity=4,
            purchase_price=Decimal("19000000"),
            supplier="PT Digma Solusindo",
            useful_life_years=8,
        ),
        Equipment(
            "Akhirarium-glass 200 L",
            brand="PT Alat Lab Nusantara",
            model="AQUA-200",
            quantity=2,
            purchase_price=Decimal("15000000"),
            supplier="Kontraktor Alat Laboratorium",
            useful_life_years=12,
        ),
        Equipment(
            "Pompa Sampling Air",
            brand="PT Alat Lab Nusantara",
            model="PMP-12V",
            quantity=3,
            purchase_price=Decimal("4500000"),
            supplier="PT Digma Solusindo",
            useful_life_years=6,
        ),
        Equipment(
            "GPS Handheld",
            brand="Garmin",
            model="GPSMAP 64",
            quantity=2,
            purchase_price=Decimal("6500000"),
            supplier="PT Garmin Indonesia",
            useful_life_years=6,
        ),
        Equipment(
            "Timbangan Digital 0.01 g",
            brand="Ohaus",
            model="SHX 2500",
            quantity=2,
            purchase_price=Decimal("7500000"),
            supplier="PT Digma Solusindo",
            useful_life_years=8,
        ),
        Equipment(
            "Water Bath Digital",
            brand="IKA",
            model="HBR 4 digital",
            quantity=2,
            purchase_price=Decimal("6500000"),
            supplier="PT Digma Solusindo",
            useful_life_years=8,
        ),
    ),
    computer_units=3,
)

TEKSIP_PROFILE = Profile(
    key="teksip",
    label="Teknik Sipil",
    consumables=(
        Consumable("Semen Portland Composite", "sak", Decimal("20"), Decimal("10")),
        Consumable("Pasir Silika", "sak", Decimal("10"), Decimal("5")),
        Consumable("Besi Beton Ulir 10 mm", "batang", Decimal("30"), Decimal("15")),
        Consumable("Cat SEM", "botol", Decimal("6"), Decimal("3")),
        Consumable("Lem Kayu", "botol", Decimal("4"), Decimal("2")),
        Consumable("Kertas Millimeter", "roll", Decimal("4"), Decimal("2")),
        Consumable("Kawat Nyamat", "roll", Decimal("3"), Decimal("1")),
        Consumable("Sarung Tangan Kerja", "pair", Decimal("10"), Decimal("5")),
        Consumable("Kacamata Safety", "pcs", Decimal("8"), Decimal("4")),
        Consumable("Alat Uji Beton Kubus 150 mm", "set", Decimal("4"), Decimal("2")),
        Consumable("Kabel NYY 4 x 25 mm", "roll", Decimal("2"), Decimal("1")),
    ),
    equipment=(
        Equipment(
            "Universal Testing Machine 1000 kN",
            brand="Tinius Olsen",
            model="1U-1000",
            quantity=1,
            purchase_price=Decimal("850000000"),
            supplier="PT Teknindo Akses Industri",
            useful_life_years=15,
        ),
        Equipment(
            "Mesin Pengaduk Beton 60 L",
            brand="PT Alat Lab Nusantara",
            model="MIX-60",
            quantity=1,
            purchase_price=Decimal("32000000"),
            supplier="Kontraktor Alat Laboratorium",
            useful_life_years=10,
        ),
        Equipment(
            "Concrete Vibrator 5 HP",
            brand="Mikasa",
            model="MV-5",
            quantity=2,
            purchase_price=Decimal("9500000"),
            supplier="PT Sinar Mas Teknik",
            useful_life_years=8,
        ),
        Equipment(
            "Load Cell Set 1000 kN",
            brand="HBM",
            model="C2-1000",
            quantity=2,
            purchase_price=Decimal("42000000"),
            supplier="PT Teknindo Akses Industri",
            useful_life_years=12,
        ),
        Equipment(
            "Theodolit Digital 2\"",
            brand="Topcon",
            model="DT-200",
            quantity=4,
            purchase_price=Decimal("38000000"),
            supplier="PT Surveyindo",
            useful_life_years=12,
        ),
        Equipment(
            "Total Station 2\"",
            brand="Topcon",
            model="GT-1001",
            quantity=2,
            purchase_price=Decimal("135000000"),
            supplier="PT Surveyindo",
            useful_life_years=12,
        ),
        Equipment(
            "Set Peluncur Beton 150 mm",
            brand="PT Alat Lab Nusantara",
            model="PLB-150",
            quantity=2,
            purchase_price=Decimal("7500000"),
            supplier="PT Sinar Mas Teknik",
            useful_life_years=10,
        ),
        Equipment(
            "Timbangan Digital 30 kg",
            brand="Ohaus",
            model="Ranger 3000",
            quantity=1,
            purchase_price=Decimal("6500000"),
            supplier="PT Digma Solusindo",
            useful_life_years=8,
        ),
        Equipment(
            "Soil Triaxial Test Set",
            brand="Controls Group",
            model="TTS-2",
            quantity=1,
            purchase_price=Decimal("250000000"),
            supplier="PT Teknindo Akses Industri",
            useful_life_years=15,
        ),
        Equipment(
            "Neraca Analitik 220 g",
            brand="Ohaus",
            model="Pioneer PX224",
            quantity=1,
            purchase_price=Decimal("22400000"),
            supplier="PT Digma Solusindo",
            useful_life_years=10,
        ),
    ),
    computer_units=6,
)

LINGKUNGAN_PROFILE = Profile(
    key="lingkungan",
    label="Teknik Lingkungan",
    consumables=(
        Consumable("Reagen COD (Dichromate)", "botol", Decimal("4"), Decimal("2")),
        Consumable("Reagen BOD", "botol", Decimal("3"), Decimal("1")),
        Consumable("Buffer pH 4.01", "botol", Decimal("2"), Decimal("1")),
        Consumable("Buffer pH 7.00", "botol", Decimal("2"), Decimal("1")),
        Consumable("Larutan Standar TDS 1413 uS/cm", "botol", Decimal("2"), Decimal("1")),
        Consumable("Kertas pH Universal", "roll", Decimal("3"), Decimal("1")),
        Consumable("Botol Sample HDPE 500 ml", "pcs", Decimal("24"), Decimal("12")),
        Consumable("Kain Filter Whatman 0.45 um", "box", Decimal("2"), Decimal("1")),
        Consumable("Alkohol 70%", "botol", Decimal("6"), Decimal("2")),
        Consumable("Sarung Tangan Nitril", "box", Decimal("4"), Decimal("2")),
        Consumable("Gas Canister 20 L", "unit", Decimal("2"), Decimal("1")),
        Consumable("Blangku Sampah Steril", "pcs", Decimal("12"), Decimal("6")),
    ),
    equipment=(
        Equipment(
            "COD Incubator 150 C",
            brand="Hanna Instruments",
            model="HI 9900M",
            quantity=1,
            purchase_price=Decimal("55000000"),
            supplier="PT Digma Solusindo",
            useful_life_years=10,
        ),
        Equipment(
            "BOD Incubator 20 C",
            brand="Memmert",
            model="WB 400",
            quantity=1,
            purchase_price=Decimal("38000000"),
            supplier="PT Digma Solusindo",
            useful_life_years=10,
        ),
        Equipment(
            "Spektrofotometer UV-Vis",
            brand="Shimadzu",
            model="UV-1800",
            quantity=2,
            purchase_price=Decimal("35000000"),
            supplier="PT Shimadzu Indonesia",
            useful_life_years=10,
        ),
        Equipment(
            "Muffle Furnace 1000 C",
            brand="Nabertherm",
            model="L 9/11/SKM",
            quantity=1,
            purchase_price=Decimal("55000000"),
            supplier="PT Digma Solusindo",
            useful_life_years=12,
        ),
        Equipment(
            "Gas Analyzer Portable",
            brand="MSA",
            model="GasAlertMax",
            quantity=2,
            purchase_price=Decimal("68000000"),
            supplier="PT Digma Solusindo",
            useful_life_years=10,
        ),
        Equipment(
            "Sound Level Meter Class 1",
            brand="Svantek",
            model="SV 971A",
            quantity=2,
            purchase_price=Decimal("28000000"),
            supplier="PT Digma Solusindo",
            useful_life_years=10,
        ),
        Equipment(
            "Dust Sampler PM10",
            brand="SKC",
            model="GRAVITY 100",
            quantity=1,
            purchase_price=Decimal("45000000"),
            supplier="PT Digma Solusindo",
            useful_life_years=10,
        ),
        Equipment(
            "Timbangan Digital 0.01 g",
            brand="Ohaus",
            model="SHX 2500",
            quantity=2,
            purchase_price=Decimal("7500000"),
            supplier="PT Digma Solusindo",
            useful_life_years=8,
        ),
        Equipment(
            "pH Meter Benchtop",
            brand="Mettler Toledo",
            model="S220",
            quantity=2,
            purchase_price=Decimal("18000000"),
            supplier="PT Digma Solusindo",
            useful_life_years=8,
        ),
        Equipment(
            "Autoclave 30 L",
            brand="Hirayama",
            model="HVT-30",
            quantity=1,
            purchase_price=Decimal("8500000"),
            supplier="PT Alfamedia Medika",
            useful_life_years=10,
        ),
    ),
    computer_units=4,
)

ARSITEKTUR_PROFILE = Profile(
    key="arsitektur",
    label="Arsitektur",
    consumables=(
        Consumable("Kertas Plano A0", "lembar", Decimal("30"), Decimal("15")),
        Consumable("Kertas A3 80 g", "rim", Decimal("4"), Decimal("2")),
        Consumable("Pen 0.5 mm", "pcs", Decimal("12"), Decimal("6")),
        Consumable("Gambar Arsitektur", "botol", Decimal("6"), Decimal("3")),
        Consumable("Kertas Karbon", "lembar", Decimal("10"), Decimal("5")),
        Consumable("Tape Lak", "roll", Decimal("6"), Decimal("3")),
        Consumable("Foam Board 5 mm", "lembar", Decimal("10"), Decimal("5")),
        Consumable("Styrofoam Block", "lembar", Decimal("8"), Decimal("4")),
        Consumable("Lem Kayu", "botol", Decimal("3"), Decimal("1")),
        Consumable("Sketsa Block", "lembar", Decimal("12"), Decimal("6")),
    ),
    equipment=(
        Equipment(
            "Printer 3D Resin",
            brand="Creality",
            model="Halot Mag",
            quantity=2,
            purchase_price=Decimal("15000000"),
            supplier="PT Digma Solusindo",
            useful_life_years=5,
        ),
        Equipment(
            "Plotter A0 24 inch",
            brand="Canon",
            model="imagePROGRAF PRO-1000",
            quantity=1,
            purchase_price=Decimal("145000000"),
            supplier="PT Canon Indonesia",
            useful_life_years=8,
        ),
        Equipment(
            "Kamera DSLR",
            brand="Canon",
            model="EOS 1500D",
            quantity=3,
            purchase_price=Decimal("12000000"),
            supplier="PT Canon Indonesia",
            useful_life_years=6,
        ),
        Equipment(
            "Drone Aerial 4K",
            brand="DJI",
            model="Mini 4 Pro",
            quantity=1,
            purchase_price=Decimal("18500000"),
            supplier="PT Digma Solusindo",
            useful_life_years=4,
        ),
        Equipment(
            "Workstation Grafis CAD",
            brand="ASUS",
            model="ExpertCenter D500 MD",
            quantity=8,
            purchase_price=Decimal("32000000"),
            supplier="PT ASUS Indonesia",
            useful_life_years=6,
        ),
        Equipment(
            "Tablet Grafis",
            brand="Wacom",
            model="Intuos Pro M",
            quantity=4,
            purchase_price=Decimal("9500000"),
            supplier="PT Digma Solusindo",
            useful_life_years=6,
        ),
        Equipment(
            "Model Fisik Benda Bangunan",
            brand="PT Alat Lab Nusantara",
            model="MFB-01",
            quantity=2,
            purchase_price=Decimal("25000000"),
            supplier="Kontraktor Alat Laboratorium",
            useful_life_years=10,
        ),
        Equipment(
            "Total Station 2\"",
            brand="Topcon",
            model="GT-1001",
            quantity=1,
            purchase_price=Decimal("135000000"),
            supplier="PT Surveyindo",
            useful_life_years=12,
        ),
        Equipment(
            "Laptop Field Survey",
            brand="Lenovo",
            model="ThinkPad E14",
            quantity=3,
            purchase_price=Decimal("12500000"),
            supplier="PT Lenovo Indonesia",
            useful_life_years=5,
        ),
    ),
    computer_units=10,
)

KOMPUTER_PROFILE = Profile(
    key="komputer",
    label="Sistem Informasi & Komputasi",
    consumables=(
        Consumable("Kertas A4 80 g", "rim", Decimal("10"), Decimal("4")),
        Consumable("Tinta Printer Laser Black", "botol", Decimal("2"), Decimal("1")),
        Consumable("Kabel LAN Cat 6 305 m", "roll", Decimal("2"), Decimal("1")),
        Consumable("Kabel HDMI 3 m", "pcs", Decimal("6"), Decimal("3")),
        Consumable("Flashdisk 64 GB", "pcs", Decimal("8"), Decimal("4")),
        Consumable("Keyboard USB", "pcs", Decimal("3"), Decimal("2")),
        Consumable("Mouse Optik", "pcs", Decimal("3"), Decimal("2")),
        Consumable("Headset Gaming", "pcs", Decimal("4"), Decimal("2")),
        Consumable("Papan Tulis Marker", "pcs", Decimal("12"), Decimal("6")),
        Consumable("Paket Lisensi Antivirus", "unit", Decimal("4"), Decimal("2")),
    ),
    equipment=(
        Equipment(
            "Desktop PC Laboratorium",
            brand="ASUS",
            model="ExpertCenter D500 MD",
            quantity=20,
            purchase_price=Decimal("18500000"),
            supplier="PT ASUS Indonesia",
            useful_life_years=6,
        ),
        Equipment(
            "Server Rackmount 2U",
            brand="Dell",
            model="PowerEdge R450",
            quantity=2,
            purchase_price=Decimal("42000000"),
            supplier="PT Ellips Sciences",
            useful_life_years=8,
        ),
        Equipment(
            "Switch Managed 24 Port",
            brand="Cisco",
            model="CBS350-24T",
            quantity=3,
            purchase_price=Decimal("12500000"),
            supplier="PT Ellips Sciences",
            useful_life_years=8,
        ),
        Equipment(
            "Access Point WiFi 6",
            brand="Ubiquiti",
            model="U6-Plus",
            quantity=5,
            purchase_price=Decimal("5500000"),
            supplier="PT Ellips Sciences",
            useful_life_years=6,
        ),
        Equipment(
            "UPS 3 kVA",
            brand="APC",
            model="SRT3000XLI",
            quantity=3,
            purchase_price=Decimal("28000000"),
            supplier="PT Ellips Sciences",
            useful_life_years=6,
        ),
        Equipment(
            "Printer Laser Monochrome",
            brand="HP",
            model="LaserJet M404dn",
            quantity=2,
            purchase_price=Decimal("6500000"),
            supplier="PT HP Indonesia",
            useful_life_years=6,
        ),
        Equipment(
            "Proyektor XGA 3500 Lumen",
            brand="Epson",
            model="EB-FH52",
            quantity=2,
            purchase_price=Decimal("18500000"),
            supplier="PT Epson Indonesia",
            useful_life_years=6,
        ),
        Equipment(
            "Laptop Praktikan",
            brand="Lenovo",
            model="IdeaPad 3 15",
            quantity=10,
            purchase_price=Decimal("9500000"),
            supplier="PT Lenovo Indonesia",
            useful_life_years=5,
        ),
        Equipment(
            "Rack Server Switch 48 Port",
            brand="TP-Link",
            model="TL-SG3452XS",
            quantity=1,
            purchase_price=Decimal("18000000"),
            supplier="PT Ellips Sciences",
            useful_life_years=8,
        ),
        Equipment(
            "Webcam HD 1080p",
            brand="Logitech",
            model="C920",
            quantity=6,
            purchase_price=Decimal("2200000"),
            supplier="PT Ellips Sciences",
            useful_life_years=5,
        ),
    ),
    computer_units=20,
)

MATEMATIKA_PROFILE = Profile(
    key="matematika",
    label="Matematika & Komputasi Ilmiah",
    consumables=(
        Consumable("Kertas A4 80 g", "rim", Decimal("8"), Decimal("3")),
        Consumable("Tinta Printer Laser Black", "botol", Decimal("2"), Decimal("1")),
        Consumable("Flashdisk 64 GB", "pcs", Decimal("6"), Decimal("3")),
        Consumable("Keyboard USB", "pcs", Decimal("2"), Decimal("1")),
        Consumable("Mouse Optik", "pcs", Decimal("2"), Decimal("1")),
        Consumable("Kalkulator Grafik", "pcs", Decimal("4"), Decimal("2")),
        Consumable("Papan Tulis Marker", "pcs", Decimal("10"), Decimal("5")),
        Consumable("Buku Tulis Buku Besar", "pcs", Decimal("20"), Decimal("10")),
    ),
    equipment=(
        Equipment(
            "Workstation Komputasi Ilmiah",
            brand="ASUS",
            model="ExpertCenter D500 MD",
            quantity=10,
            purchase_price=Decimal("22000000"),
            supplier="PT ASUS Indonesia",
            useful_life_years=6,
        ),
        Equipment(
            "Cluster Komputasi 4 Node",
            brand="Supermicro",
            model="SYS-1029U",
            quantity=1,
            purchase_price=Decimal("650000000"),
            supplier="PT Ellips Sciences",
            useful_life_years=10,
        ),
        Equipment(
            "Proyektor XGA 3500 Lumen",
            brand="Epson",
            model="EB-FH52",
            quantity=1,
            purchase_price=Decimal("18500000"),
            supplier="PT Epson Indonesia",
            useful_life_years=6,
        ),
        Equipment(
            "Laptop Praktikan",
            brand="Lenovo",
            model="IdeaPad 3 15",
            quantity=6,
            purchase_price=Decimal("9500000"),
            supplier="PT Lenovo Indonesia",
            useful_life_years=5,
        ),
        Equipment(
            "Switch Managed 24 Port",
            brand="Cisco",
            model="CBS350-24T",
            quantity=2,
            purchase_price=Decimal("12500000"),
            supplier="PT Ellips Sciences",
            useful_life_years=8,
        ),
    ),
    computer_units=10,
)

INSTRUMENTASI_PROFILE = Profile(
    key="instrumentasi",
    label="Instrumentasi",
    consumables=(
        Consumable("Kabel Jumper Set", "set", Decimal("4"), Decimal("2")),
        Consumable("Konektor BNC", "pcs", Decimal("20"), Decimal("10")),
        Consumable("IC Electronics Assorted", "pack", Decimal("3"), Decimal("1")),
        Consumable("Solder Timah 0.7 mm", "roll", Decimal("3"), Decimal("1")),
        Consumable("Soldering Flux", "botol", Decimal("3"), Decimal("1")),
        Consumable("PCB Kosong 70x90 mm", "lembar", Decimal("10"), Decimal("5")),
        Consumable("Kertas A4 80 g", "rim", Decimal("6"), Decimal("3")),
        Consumable("Tinta Printer Laser Black", "botol", Decimal("2"), Decimal("1")),
        Consumable("Komponen Resistor 1/4 W", "pack", Decimal("3"), Decimal("1")),
    ),
    equipment=(
        Equipment(
            "Osiloskop Digital 4 Channel 100 MHz",
            brand="Rigol",
            model="DS1054Z",
            quantity=6,
            purchase_price=Decimal("9500000"),
            supplier="PT Digma Solusindo",
            useful_life_years=8,
        ),
        Equipment(
            "Multimeter Digital True RMS",
            brand="Fluke",
            model="87 V",
            quantity=8,
            purchase_price=Decimal("8500000"),
            supplier="PT Digma Solusindo",
            useful_life_years=8,
        ),
        Equipment(
            "Function Generator 20 MHz",
            brand="Rigol",
            model="DG1022",
            quantity=5,
            purchase_price=Decimal("7200000"),
            supplier="PT Digma Solusindo",
            useful_life_years=8,
        ),
        Equipment(
            "Power Supply DC 0-30 V 5 A",
            brand="Rigol",
            model="DP832",
            quantity=6,
            purchase_price=Decimal("7500000"),
            supplier="PT Digma Solusindo",
            useful_life_years=8,
        ),
        Equipment(
            "Trainer PLC Modular",
            brand="Louvre",
            model="PLC-14",
            quantity=4,
            purchase_price=Decimal("32000000"),
            supplier="PT Digma Solusindo",
            useful_life_years=10,
        ),
        Equipment(
            "Trainer Elektronika Dasar",
            brand="Louvre",
            model="ELT-08",
            quantity=4,
            purchase_price=Decimal("22000000"),
            supplier="PT Digma Solusindo",
            useful_life_years=10,
        ),
        Equipment(
            "Oscilloscope Storage 4 Channel",
            brand="Tektronix",
            model="TBS1052B",
            quantity=2,
            purchase_price=Decimal("18500000"),
            supplier="PT Digma Solusindo",
            useful_life_years=10,
        ),
        Equipment(
            "Hot Air Station 60 W",
            brand="Hakko",
            model="FR-301",
            quantity=6,
            purchase_price=Decimal("3200000"),
            supplier="PT Digma Solusindo",
            useful_life_years=6,
        ),
        Equipment(
            "Workstation Instrumentasi",
            brand="ASUS",
            model="ExpertCenter D500 MD",
            quantity=6,
            purchase_price=Decimal("18500000"),
            supplier="PT ASUS Indonesia",
            useful_life_years=6,
        ),
    ),
    computer_units=6,
)

GREENHOUSE_PROFILE = Profile(
    key="greenhouse",
    label="Smart Greenhouse",
    consumables=(
        Consumable("Media Tanah", "sak", Decimal("10"), Decimal("5")),
        Consumable("Pupuk NPK", "sak", Decimal("5"), Decimal("2")),
        Consumable("Polybag 5 inci", "pcs", Decimal("500"), Decimal("200")),
        Consumable("Benih Sayuran", "pack", Decimal("8"), Decimal("3")),
        Consumable("Pupuk Organik Granular", "sak", Decimal("4"), Decimal("2")),
        Consumable("Alat Pemotong Tanaman", "pcs", Decimal("6"), Decimal("3")),
        Consumable("Tali Plastik", "roll", Decimal("3"), Decimal("1")),
        Consumable("Label Tanaman", "pack", Decimal("4"), Decimal("2")),
        Consumable("Botol Semprot 1 L", "pcs", Decimal("8"), Decimal("4")),
    ),
    equipment=(
        Equipment(
            "Rak Greenhouse Bertingkat",
            brand="PT Alat Lab Nusantara",
            model="RG-3T",
            quantity=8,
            purchase_price=Decimal("4500000"),
            supplier="Kontraktor Alat Laboratorium",
            useful_life_years=12,
        ),
        Equipment(
            "Sistem Irigasi Otomatis Greenhouse",
            brand="PT Alat Lab Nusantara",
            model="IRR-GH",
            quantity=2,
            purchase_price=Decimal("18000000"),
            supplier="Kontraktor Alat Laboratorium",
            useful_life_years=10,
        ),
        Equipment(
            "Sensor Kelembapan dan Suhu Tanaman",
            brand="PT Alat Lab Nusantara",
            model="SEN-IOT-02",
            quantity=12,
            purchase_price=Decimal("2500000"),
            supplier="PT Digma Solusindo",
            useful_life_years=5,
        ),
        Equipment(
            "Weather Station Mini",
            brand="PT Alat Lab Nusantara",
            model="WS-MINI",
            quantity=2,
            purchase_price=Decimal("12000000"),
            supplier="PT Digma Solusindo",
            useful_life_years=8,
        ),
        Equipment(
            "Incubator Benih 25 C",
            brand="Memmert",
            model="PF-25",
            quantity=2,
            purchase_price=Decimal("22000000"),
            supplier="PT Digma Solusindo",
            useful_life_years=10,
        ),
        Equipment(
            "Timbangan Digital 30 kg",
            brand="Ohaus",
            model="Ranger 3000",
            quantity=2,
            purchase_price=Decimal("6500000"),
            supplier="PT Digma Solusindo",
            useful_life_years=8,
        ),
        Equipment(
            "Kipas Greenhouse 36 inch",
            brand="PT Alat Lab Nusantara",
            model="FAN-GH36",
            quantity=4,
            purchase_price=Decimal("6500000"),
            supplier="Kontraktor Alat Laboratorium",
            useful_life_years=8,
        ),
        Equipment(
            "Laptop Monitoring Greenhouse",
            brand="Lenovo",
            model="IdeaPad 3 15",
            quantity=2,
            purchase_price=Decimal("9500000"),
            supplier="PT Lenovo Indonesia",
            useful_life_years=5,
        ),
    ),
    computer_units=2,
)


#: Profil yang dipakai bersama seluruh laboratorium.
GENERIC_CONSUMABLES: tuple[Consumable, ...] = (
    Consumable("Sarung Tangan Lateks", "box", Decimal("3"), Decimal("1")),
    Consumable("Alkohol 70%", "botol", Decimal("4"), Decimal("2")),
    Consumable("Tisu Lab", "roll", Decimal("4"), Decimal("2")),
    Consumable("Kabel Jumper Set", "set", Decimal("2"), Decimal("1")),
)

GENERIC_EQUIPMENT: tuple[Equipment, ...] = (
    Equipment(
        "Meja Praktikum 150 x 75 cm",
        brand="PT Alat Lab Nusantara",
        model="MP-150",
        quantity=1,
        purchase_price=Decimal("2500000"),
        supplier="Kontraktor Alat Laboratorium",
        useful_life_years=15,
        is_loanable=False,
    ),
    Equipment(
        "Kursi Praktikum",
        brand="PT Alat Lab Nusantara",
        model="KP-01",
        quantity=1,
        purchase_price=Decimal("600000"),
        supplier="Kontraktor Alat Laboratorium",
        useful_life_years=15,
        is_loanable=False,
    ),
    Equipment(
        "Lemari Kaca Bahan 2 Pintu",
        brand="PT Alat Lab Nusantara",
        model="LK-02",
        quantity=1,
        purchase_price=Decimal("4800000"),
        supplier="Kontraktor Alat Laboratorium",
        useful_life_years=15,
        is_loanable=False,
    ),
    Equipment(
        "Rak Logam 3 Shelves",
        brand="PT Alat Lab Nusantara",
        model="RL-03",
        quantity=1,
        purchase_price=Decimal("2200000"),
        supplier="Kontraktor Alat Laboratorium",
        useful_life_years=15,
        is_loanable=False,
    ),
    Equipment(
        "Meja Dosen",
        brand="PT Alat Lab Nusantara",
        model="MD-01",
        quantity=1,
        purchase_price=Decimal("3200000"),
        supplier="Kontraktor Alat Laboratorium",
        useful_life_years=15,
        is_loanable=False,
    ),
    Equipment(
        "Papan Tulis Putih 4 x 3 m",
        brand="PT Alat Lab Nusantara",
        model="PT-43",
        quantity=1,
        purchase_price=Decimal("2800000"),
        supplier="Kontraktor Alat Laboratorium",
        useful_life_years=15,
        is_loanable=False,
    ),
    Equipment(
        "Komputer Desktop Laboratorium",
        brand="ASUS",
        model="ExpertCenter D500 MD",
        quantity=4,
        purchase_price=Decimal("18500000"),
        supplier="PT ASUS Indonesia",
        useful_life_years=6,
    ),
)


#: Pemetaan kode laboratorium ke profil inventaris.
LAB_CODE_PROFILE: dict[str, str] = {
    "LAB-BIO-1": "mikrobiologi",
    "LAB-BIO-2": "biologi",
    "LAB-BIO-3": "biologi",
    "LAB-BIO-4": "biologi",
    "LAB-BIO-5": "biologi",
    "LAB-BIO-6": "mikrobiologi",
    "LAB-BIO-7": "biologi",
    "LAB-BIO-8": "biologi",
    "LAB-FST-1": "biologi",
    "LAB-FST-2": "kimia",
    "LAB-FST-3": "instrumentasi",
    "LAB-FST-4": "greenhouse",
    "LAB-FST-5": "greenhouse",
    "LAB-ILKEL-1": "kimia",
    "LAB-ILKEL-2": "mikrobiologi",
    "LAB-ILKEL-3": "kelautan",
    "LAB-ILKEL-4": "kelautan",
    "LAB-ILKEL-5": "kelautan",
    "LAB-ILKEL-6": "kelautan",
    "LAB-ILKEL-7": "kelautan",
    "LAB-ILKEL-8": "kelautan",
    "LAB-MTK-1": "matematika",
    "LAB-MTK-2": "matematika",
    "LAB-MTK-3": "matematika",
    "LAB-MTK-4": "komputer",
    "LAB-MTK-5": "biologi",
    "LAB-MTK-6": "matematika",
    "LAB-SI-1": "komputer",
    "LAB-SI-2": "komputer",
    "LAB-SI-3": "komputer",
    "LAB-SI-4": "komputer",
    "LAB-SI-5": "komputer",
    "LAB-SI-6": "komputer",
    "LAB-TEKSIP-1": "teksip",
    "LAB-TEKSIP-2": "teksip",
    "LAB-TEKSIP-3": "teksip",
    "LAB-TEKSIP-4": "teksip",
    "LAB-TEKSIP-5": "teksip",
    "LAB-TEKSIP-6": "teksip",
    "LAB-TEKSIP-7": "teksip",
    "LAB-TEKSIP-8": "komputer",
    "LAB-TEKSIP-9": "komputer",
    "LAB-TL-1": "lingkungan",
    "LAB-TL-2": "kimia",
    "LAB-TL-3": "mikrobiologi",
    "LAB-TL-4": "lingkungan",
    "LAB-TL-5": "lingkungan",
    "LAB-TL-6": "lingkungan",
    "LAB-TL-7": "lingkungan",
    "LAB-TL-8": "lingkungan",
    "LAB-ARSI-1": "komputer",
    "LAB-ARSI-2": "komputer",
    "LAB-ARSI-3": "arsitektur",
    "LAB-ARSI-4": "arsitektur",
    "LAB-ARSI-5": "arsitektur",
    "LAB-ARSI-6": "arsitektur",
    "LAB-ARSI-7": "arsitektur",
    "LAB-ARSI-8": "arsitektur",
    "LAB-ARSI-9": "arsitektur",
    "LAB-ARSI-10": "arsitektur",
}

PROFILES: dict[str, Profile] = {
    p.key: p for p in (
        BIO_PROFILE,
        KIMIA_PROFILE,
        MIKROBIOLOGI_PROFILE,
        KELAUTAN_PROFILE,
        TEKSIP_PROFILE,
        LINGKUNGAN_PROFILE,
        ARSITEKTUR_PROFILE,
        KOMPUTER_PROFILE,
        MATEMATIKA_PROFILE,
        INSTRUMENTASI_PROFILE,
        GREENHOUSE_PROFILE,
    )
}


#: Pohon kategori: induk -> daftar anak (kode, nama).
CATEGORY_TREE: tuple[tuple[str, str, tuple[tuple[str, str], ...]], ...] = (
    (
        "LBL",
        "Bahan & Alat Laboratorium",
        (
            ("LBL-BHN", "Bahan Habis Pakai"),
            ("LBL-ALT", "Alat Jangka Panjang"),
        ),
    ),
    (
        "LBL-BHN",
        "Bahan Habis Pakai",
        (
            ("BHN-KIM", "Bahan Kimia"),
            ("BHN-BIO", "Bahan Biologi"),
            ("BHN-MIK", "Bahan Mikrobiologi"),
            ("BHN-KEL", "Bahan Kelautan"),
            ("BHN-SIP", "Bahan Teknik Sipil"),
            ("BHN-LIN", "Bahan Teknik Lingkungan"),
            ("BHN-ARS", "Bahan Arsitektur"),
            ("BHN-KOM", "Bahan Komputer"),
            ("BHN-INS", "Bahan Instrumentasi"),
            ("BHN-AGR", "Bahan Agraria"),
            ("BHN-UMU", "Bahan Umum"),
        ),
    ),
    (
        "LBL-ALT",
        "Alat Jangka Panjang",
        (
            ("ALT-MIK", "Mikroskop dan Instrumen Ukur"),
            ("ALT-SPE", "Peralatan Proses dan Pemrosesan"),
            ("ALT-KOM", "Perangkat Komputer dan Jaringan"),
            ("ALT-PER", "Perlengkapan Ruang Praktikum"),
            ("ALT-KEL", "Peralatan Sampling"),
            ("ALT-SIP", "Peralatan Uji Struktur"),
            ("ALT-ARS", "Peralatan Studio dan Dokumentasi"),
            ("ALT-INS", "Peralatan Instrumentasi Listrik"),
            ("ALT-AGR", "Peralatan Smart Greenhouse"),
        ),
    ),
)


#: Prefix kode kategori item per profil.
PROFILE_CATEGORY_PREFIX: dict[str, str] = {
    "biologi": "BHN-BIO",
    "kimia": "BHN-KIM",
    "mikrobiologi": "BHN-MIK",
    "kelautan": "BHN-KEL",
    "teksip": "BHN-SIP",
    "lingkungan": "BHN-LIN",
    "arsitektur": "BHN-ARS",
    "komputer": "BHN-KOM",
    "matematika": "BHN-KOM",
    "instrumentasi": "BHN-INS",
    "greenhouse": "BHN-AGR",
}

PROFILE_EQUIPMENT_CATEGORY: dict[str, str] = {
    "biologi": "ALT-SPE",
    "kimia": "ALT-SPE",
    "mikrobiologi": "ALT-SPE",
    "kelautan": "ALT-KEL",
    "teksip": "ALT-SIP",
    "lingkungan": "ALT-SPE",
    "arsitektur": "ALT-ARS",
    "komputer": "ALT-KOM",
    "matematika": "ALT-KOM",
    "instrumentasi": "ALT-INS",
    "greenhouse": "ALT-AGR",
}


# ------------------------------------------------------------------ helpers


def _slug(text: str) -> str:
    """Kode aset unik & stabil dari nama item."""
    cleaned = re.sub(r"[^A-Za-z0-9]+", "-", text).strip("-").upper()
    return cleaned[:24]


async def _get_actor(session: AsyncSession, tenant_id: uuid.UUID) -> uuid.UUID:
    """Pengguna yang dipakai sebagai pencatat mutasi stok."""
    admin = (
        await session.execute(
            select(User)
            .join(
                TenantMember,
                TenantMember.user_id == User.id,
            )
            .where(
                TenantMember.tenant_id == tenant_id,
                TenantMember.deleted_at.is_(None),
                User.deleted_at.is_(None),
            )
            .order_by(User.email)
            .limit(1)
        )
    ).scalar_one_or_none()
    if admin is None:
        admin = (
            await session.execute(select(User).where(User.deleted_at.is_(None)).limit(1))
        ).scalar_one()
    return admin.id


async def _ensure_category(
    session: AsyncSession,
    tenant_id: uuid.UUID,
    code: str,
    name: str,
    parent_id: uuid.UUID | None,
) -> AssetCategory:
    existing = (
        await session.execute(
            select(AssetCategory).where(
                AssetCategory.tenant_id == tenant_id,
                AssetCategory.code == code,
                AssetCategory.deleted_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    if existing is not None:
        return existing

    category = AssetCategory(
        tenant_id=tenant_id,
        parent_id=parent_id,
        code=code,
        name=name,
    )
    session.add(category)
    await session.flush()
    return category


async def _ensure_item(
    session: AsyncSession,
    tenant_id: uuid.UUID,
    *,
    category_id: uuid.UUID,
    name: str,
    tracking_mode: str,
    brand: str | None = None,
    model: str | None = None,
    description: str | None = None,
    unit_name: str | None = None,
    min_stock_threshold: Decimal | None = None,
    is_loanable: bool = False,
) -> AssetItem:
    existing = (
        await session.execute(
            select(AssetItem).where(
                AssetItem.tenant_id == tenant_id,
                AssetItem.category_id == category_id,
                AssetItem.name == name,
                AssetItem.deleted_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    if existing is not None:
        return existing

    item = AssetItem(
        tenant_id=tenant_id,
        category_id=category_id,
        name=name,
        brand=brand,
        model=model,
        description=description,
        tracking_mode=tracking_mode,
        unit_name=unit_name,
        min_stock_threshold=min_stock_threshold,
        is_loanable=is_loanable,
        loan_rules={"max_days": 3, "require_approval": True},
        is_active=True,
    )
    session.add(item)
    await session.flush()
    return item


async def _ensure_location(
    session: AsyncSession,
    tenant_id: uuid.UUID,
    *,
    code: str,
    name: str,
    org_unit_id: uuid.UUID | None,
    room_id: uuid.UUID | None,
) -> StorageLocation:
    existing = (
        await session.execute(
            select(StorageLocation).where(
                StorageLocation.tenant_id == tenant_id,
                StorageLocation.code == code,
                StorageLocation.deleted_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    if existing is not None:
        return existing

    location = StorageLocation(
        tenant_id=tenant_id,
        org_unit_id=org_unit_id,
        room_id=room_id,
        code=code,
        name=name,
    )
    session.add(location)
    await session.flush()
    return location


async def _ensure_stock(
    session: AsyncSession,
    tenant_id: uuid.UUID,
    *,
    item_id: uuid.UUID,
    location_id: uuid.UUID,
    quantity: Decimal,
    actor_id: uuid.UUID,
    notes: str,
) -> AssetStock | None:
    existing = (
        await session.execute(
            select(AssetStock).where(
                AssetStock.tenant_id == tenant_id,
                AssetStock.item_id == item_id,
                AssetStock.location_id == location_id,
            )
        )
    ).scalar_one_or_none()
    if existing is not None:
        return None

    stock = AssetStock(
        tenant_id=tenant_id,
        item_id=item_id,
        location_id=location_id,
        quantity=quantity,
    )
    session.add(stock)
    await session.flush()

    if quantity != 0:
        session.add(
            AssetStockLog(
                tenant_id=tenant_id,
                stock_id=stock.id,
                actor_id=actor_id,
                change_type="stock_in",
                quantity=quantity,
                quantity_after=quantity,
                ref_type="seed",
                notes=notes,
            )
        )
    return stock


async def _ensure_unit(
    session: AsyncSession,
    tenant_id: uuid.UUID,
    *,
    item_id: uuid.UUID,
    location_id: uuid.UUID,
    asset_code: str,
    serial_number: str | None,
    purchase_price: Decimal | None,
    supplier: str | None,
    funding_source: str | None,
    useful_life_years: int | None,
    purchase_date: date,
    warranty_expires_at: date | None,
    notes: str | None,
) -> AssetUnit | None:
    existing = (
        await session.execute(
            select(AssetUnit).where(
                AssetUnit.tenant_id == tenant_id,
                AssetUnit.asset_code == asset_code,
                AssetUnit.deleted_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    if existing is not None:
        return None

    unit = AssetUnit(
        tenant_id=tenant_id,
        item_id=item_id,
        location_id=location_id,
        asset_code=asset_code,
        serial_number=serial_number,
        lifecycle_status="available",
        condition_status="good",
        purchase_date=purchase_date,
        purchase_price=purchase_price,
        supplier=supplier,
        funding_source=funding_source,
        warranty_expires_at=warranty_expires_at,
        useful_life_years=useful_life_years,
        notes=notes,
    )
    session.add(unit)
    await session.flush()
    return unit


# -------------------------------------------------------------------- seeder


async def seed_asset_inventory(
    session: AsyncSession,
    *,
    tenant_slug: str = DEFAULT_TENANT_SLUG,
    verbose: bool = True,
) -> dict[str, int]:
    """Isi inventaris bahan & alat untuk seluruh laboratorium milik tenant."""
    tenant = (
        await session.execute(
            select(Tenant).where(
                Tenant.slug == tenant_slug, Tenant.deleted_at.is_(None)
            )
        )
    ).scalar_one_or_none()
    if tenant is None:
        raise RuntimeError(f"Tenant '{tenant_slug}' tidak ditemukan.")
    tenant_id = tenant.id

    actor_id = await _get_actor(session, tenant_id)

    # 1. Kategori
    category_ids: dict[str, uuid.UUID] = {}
    for parent_code, parent_name, children in CATEGORY_TREE:
        parent = await _ensure_category(session, tenant_id, parent_code, parent_name, None)
        category_ids[parent_code] = parent.id
        for child_code, child_name in children:
            child = await _ensure_category(
                session, tenant_id, child_code, child_name, parent.id
            )
            category_ids[child_code] = child.id

    # 2. Laboratorium + ruang
    lab_units = (
        (
            await session.execute(
                select(OrgUnit).where(
                    OrgUnit.tenant_id == tenant_id,
                    OrgUnit.deleted_at.is_(None),
                    OrgUnit.type == "laboratory",
                )
            )
        )
        .scalars()
        .all()
    )
    rooms = (
        (
            await session.execute(
                select(Room).where(
                    Room.tenant_id == tenant_id, Room.deleted_at.is_(None)
                )
            )
        )
        .scalars()
        .all()
    )
    room_by_org: dict[uuid.UUID, Room] = {r.org_unit_id: r for r in rooms}

    stats = {
        "categories": len(category_ids),
        "laboratories": len(lab_units),
        "locations": 0,
        "items": 0,
        "units": 0,
        "stocks": 0,
    }

    today = date.today()
    purchase_date = today - timedelta(days=420)
    warranty = today + timedelta(days=365)

    for unit in sorted(lab_units, key=lambda u: u.code):
        profile_key = LAB_CODE_PROFILE.get(unit.code)
        if profile_key is None:
            if verbose:
                print(f"  - lewati {unit.code}: profil belum dipetakan")
            continue
        profile = PROFILES[profile_key]

        room = room_by_org.get(unit.id)
        location = await _ensure_location(
            session,
            tenant_id,
            code=f"LOC-{unit.code}",
            name=f"Rak Penyimpanan {unit.name}",
            org_unit_id=unit.id,
            room_id=room.id if room else None,
        )
        stats["locations"] += 1

        # 2a. Bahan habis pakai -> stok + ledger
        consumables = list(profile.consumables) + list(GENERIC_CONSUMABLES)
        seen_consumables: set[str] = set()
        for consumable in consumables:
            if consumable.name in seen_consumables:
                continue
            seen_consumables.add(consumable.name)

            category_code = PROFILE_CATEGORY_PREFIX.get(profile_key, "BHN-UMU")
            item = await _ensure_item(
                session,
                tenant_id,
                category_id=category_ids[category_code],
                name=consumable.name,
                tracking_mode="consumable",
                brand=consumable.brand,
                description=consumable.description,
                unit_name=consumable.unit_name,
                min_stock_threshold=consumable.min_stock_threshold,
            )
            stock = await _ensure_stock(
                session,
                tenant_id,
                item_id=item.id,
                location_id=location.id,
                quantity=consumable.quantity,
                actor_id=actor_id,
                notes="Saldo awal seeding inventaris",
            )
            if stock is not None:
                stats["stocks"] += 1

        # 2b. Alat jangka panjang -> unit fisik
        equipment = list(profile.equipment) + list(profile.extra_lab_equipment)
        equipment_category = PROFILE_EQUIPMENT_CATEGORY.get(profile_key, "ALT-PER")
        for eq in equipment:
            item = await _ensure_item(
                session,
                tenant_id,
                category_id=category_ids[equipment_category],
                name=eq.name,
                tracking_mode="individual",
                brand=eq.brand,
                model=eq.model,
                description=eq.description,
                is_loanable=eq.is_loanable,
            )
            for index in range(1, eq.quantity + 1):
                asset_code = f"{unit.code}-{_slug(eq.name)}-{index:03d}"
                created = await _ensure_unit(
                    session,
                    tenant_id,
                    item_id=item.id,
                    location_id=location.id,
                    asset_code=asset_code,
                    serial_number=f"SN{unit.code.replace('LAB-', '')}-{_slug(eq.name)[:8]}-{index:03d}",
                    purchase_price=eq.purchase_price,
                    supplier=eq.supplier,
                    funding_source=eq.funding_source,
                    useful_life_years=eq.useful_life_years,
                    purchase_date=purchase_date,
                    warranty_expires_at=warranty,
                    notes=eq.description,
                )
                if created is not None:
                    stats["units"] += 1

        if verbose:
            print(
                f"  - {unit.code} ({profile.label}): {len(seen_consumables)} bahan, "
                f"{len(equipment)} jenis alat"
            )

    # 3. Hitung item unik
    item_count = (
        await session.execute(
            select(func.count())
            .select_from(AssetItem)
            .where(
                AssetItem.tenant_id == tenant_id,
                AssetItem.deleted_at.is_(None),
            )
        )
    ).scalar_one()
    stats["items"] = int(item_count)

    await session.commit()
    return stats


async def _run(tenant_slug: str) -> None:
    async with async_session_maker() as session:
        stats = await seed_asset_inventory(session, tenant_slug=tenant_slug)
    print(f"Seeding inventaris tenant '{tenant_slug}' selesai:")
    for key, value in stats.items():
        print(f"  {key}: {value}")


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Seed inventaris bahan & alat untuk tenant berbasis laboratorium."
    )
    parser.add_argument(
        "--tenant",
        default=DEFAULT_TENANT_SLUG,
        help="Slug tenant yang akan diisi inventarisnya.",
    )
    args = parser.parse_args()
    asyncio.run(_run(args.tenant))


if __name__ == "__main__":
    main()
