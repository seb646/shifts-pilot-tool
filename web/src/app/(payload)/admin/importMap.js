import { RelationCell as RelationCell_0b36cec6bfaee6492036b2264e0839a1 } from '../../../components/admin/Cells'
import { PlainCell as PlainCell_0b36cec6bfaee6492036b2264e0839a1 } from '../../../components/admin/Cells'
import { InstitutionCell as InstitutionCell_0b36cec6bfaee6492036b2264e0839a1 } from '../../../components/admin/Cells'
import { StatusCell as StatusCell_ab7e90262632553960ea6c372de1f87a } from '../../../components/admin/StatusPill'
import { ResponseExports as ResponseExports_ba8caca707254d8e40806c88df8639ab } from '../../../components/admin/ResponseExports'
import { ResponseViewer as ResponseViewer_ea6faf14d2d3d8a8e8bda2697c8a9db5 } from '../../../components/admin/ResponseViewer'
import { BoolCell as BoolCell_0b36cec6bfaee6492036b2264e0839a1 } from '../../../components/admin/Cells'
import { AccountsDescription as AccountsDescription_b564369a058367a481e030d85bf60b21 } from '../../../components/admin/AccountActions'
import { AccountActions as AccountActions_b564369a058367a481e030d85bf60b21 } from '../../../components/admin/AccountActions'
import { SignupCodeField as SignupCodeField_b613513f62f58bcae112586dcb8f335e } from '../../../components/admin/SignupCodeField'
import { DayCell as DayCell_0b36cec6bfaee6492036b2264e0839a1 } from '../../../components/admin/Cells'
import { SignupCodeStatusCell as SignupCodeStatusCell_ab7e90262632553960ea6c372de1f87a } from '../../../components/admin/StatusPill'
import { WithdrawalPanel as WithdrawalPanel_e6c52825f8fac5717aef997fdae8673c } from '../../../components/admin/WithdrawalPanel'
import { VersionActions as VersionActions_c23c441c6f120ac0f94ea4a29337c181 } from '../../../components/admin/VersionActions'
import { LibraryListHeader as LibraryListHeader_90b300d98ea89c13c62e4e7618e849d6 } from '../../../components/admin/LibraryListHeader'
import { LibraryDescription as LibraryDescription_90b300d98ea89c13c62e4e7618e849d6 } from '../../../components/admin/LibraryListHeader'
import { DocumentActions as DocumentActions_9619684e074ba85a1c408d27812886d8 } from '../../../components/admin/DocumentActions'
import { ReportInspector as ReportInspector_bc4e213831a07d8c5c88cf37613093f2 } from '../../../components/admin/ReportInspector'
import { ReportActions as ReportActions_e90c29d9cf14fff8393641065aede6d2 } from '../../../components/admin/ReportActions'
import { RecomputeScores as RecomputeScores_a31158b1ae1ce9b604e9ff34b3548e84 } from '../../../components/admin/RecomputeScores'
import { ResourceRowLabel as ResourceRowLabel_6c043faad83a78c17cd7a5682a1612c4 } from '../../../components/admin/ResourceRowLabel'
import { NavFooter as NavFooter_3b9e48c0766d631a740babd8ba41f9aa } from '../../../components/admin/NavFooter'
import { Icon as Icon_81fda60f3e3709e861f40982a767707d } from '../../../components/admin/Brand'
import { Logo as Logo_81fda60f3e3709e861f40982a767707d } from '../../../components/admin/Brand'
import { LoginNote as LoginNote_81fda60f3e3709e861f40982a767707d } from '../../../components/admin/Brand'
import { NavDataTablesLink as NavDataTablesLink_d28f4db840ce7c7271a87d251ac6cb65 } from '../../../components/admin/NavDataTablesLink'
import { NavBrand as NavBrand_81fda60f3e3709e861f40982a767707d } from '../../../components/admin/Brand'
import { NavDashboardLink as NavDashboardLink_f21c41cb6664ab07812fb4cacb5cd539 } from '../../../components/admin/NavDashboardLink'
import { AdminFonts as AdminFonts_1a7dbd9a670a2dd0dc56d863acf43b09 } from '../../../components/admin/AdminFonts'
import { Dashboard as Dashboard_16b88e9b8c48e393fa86591406efd08f } from '../../../components/admin/Dashboard'
import { BulkAccountsView as BulkAccountsView_2f848f4112ba164d54fb96c3cb537085 } from '../../../components/admin/BulkAccountsView'
import { DataTablesView as DataTablesView_a31627ddb0163781b73da9796cfa3c45 } from '../../../components/admin/DataTablesView'
import { LibraryImportView as LibraryImportView_8331743ec3f9b4af46c75c0f74110e0f } from '../../../components/admin/LibraryImportView'
import { CollectionCards as CollectionCards_f9c02e79a4aed9a3924487c0cd4cafb1 } from '@payloadcms/next/rsc'
import { S3ClientUploadHandler as S3ClientUploadHandler_f97aa6c64367fa259c5bc0567239ef24 } from '@payloadcms/storage-s3/client'

/** @type import('payload').ImportMap */
export const importMap = {
  "/components/admin/Cells#RelationCell": RelationCell_0b36cec6bfaee6492036b2264e0839a1,
  "/components/admin/Cells#PlainCell": PlainCell_0b36cec6bfaee6492036b2264e0839a1,
  "/components/admin/Cells#InstitutionCell": InstitutionCell_0b36cec6bfaee6492036b2264e0839a1,
  "/components/admin/StatusPill#StatusCell": StatusCell_ab7e90262632553960ea6c372de1f87a,
  "/components/admin/ResponseExports#ResponseExports": ResponseExports_ba8caca707254d8e40806c88df8639ab,
  "/components/admin/ResponseViewer#ResponseViewer": ResponseViewer_ea6faf14d2d3d8a8e8bda2697c8a9db5,
  "/components/admin/Cells#BoolCell": BoolCell_0b36cec6bfaee6492036b2264e0839a1,
  "/components/admin/AccountActions#AccountsDescription": AccountsDescription_b564369a058367a481e030d85bf60b21,
  "/components/admin/AccountActions#AccountActions": AccountActions_b564369a058367a481e030d85bf60b21,
  "/components/admin/SignupCodeField#SignupCodeField": SignupCodeField_b613513f62f58bcae112586dcb8f335e,
  "/components/admin/Cells#DayCell": DayCell_0b36cec6bfaee6492036b2264e0839a1,
  "/components/admin/StatusPill#SignupCodeStatusCell": SignupCodeStatusCell_ab7e90262632553960ea6c372de1f87a,
  "/components/admin/WithdrawalPanel#WithdrawalPanel": WithdrawalPanel_e6c52825f8fac5717aef997fdae8673c,
  "/components/admin/VersionActions#VersionActions": VersionActions_c23c441c6f120ac0f94ea4a29337c181,
  "/components/admin/LibraryListHeader#LibraryListHeader": LibraryListHeader_90b300d98ea89c13c62e4e7618e849d6,
  "/components/admin/LibraryListHeader#LibraryDescription": LibraryDescription_90b300d98ea89c13c62e4e7618e849d6,
  "/components/admin/DocumentActions#DocumentActions": DocumentActions_9619684e074ba85a1c408d27812886d8,
  "/components/admin/ReportInspector#ReportInspector": ReportInspector_bc4e213831a07d8c5c88cf37613093f2,
  "/components/admin/ReportActions#ReportActions": ReportActions_e90c29d9cf14fff8393641065aede6d2,
  "/components/admin/RecomputeScores#RecomputeScores": RecomputeScores_a31158b1ae1ce9b604e9ff34b3548e84,
  "/components/admin/ResourceRowLabel#ResourceRowLabel": ResourceRowLabel_6c043faad83a78c17cd7a5682a1612c4,
  "/components/admin/NavFooter#NavFooter": NavFooter_3b9e48c0766d631a740babd8ba41f9aa,
  "/components/admin/Brand#Icon": Icon_81fda60f3e3709e861f40982a767707d,
  "/components/admin/Brand#Logo": Logo_81fda60f3e3709e861f40982a767707d,
  "/components/admin/Brand#LoginNote": LoginNote_81fda60f3e3709e861f40982a767707d,
  "/components/admin/NavDataTablesLink#NavDataTablesLink": NavDataTablesLink_d28f4db840ce7c7271a87d251ac6cb65,
  "/components/admin/Brand#NavBrand": NavBrand_81fda60f3e3709e861f40982a767707d,
  "/components/admin/NavDashboardLink#NavDashboardLink": NavDashboardLink_f21c41cb6664ab07812fb4cacb5cd539,
  "/components/admin/AdminFonts#AdminFonts": AdminFonts_1a7dbd9a670a2dd0dc56d863acf43b09,
  "/components/admin/Dashboard#Dashboard": Dashboard_16b88e9b8c48e393fa86591406efd08f,
  "/components/admin/BulkAccountsView#BulkAccountsView": BulkAccountsView_2f848f4112ba164d54fb96c3cb537085,
  "/components/admin/DataTablesView#DataTablesView": DataTablesView_a31627ddb0163781b73da9796cfa3c45,
  "/components/admin/LibraryImportView#LibraryImportView": LibraryImportView_8331743ec3f9b4af46c75c0f74110e0f,
  "@payloadcms/next/rsc#CollectionCards": CollectionCards_f9c02e79a4aed9a3924487c0cd4cafb1,
  "@payloadcms/storage-s3/client#S3ClientUploadHandler": S3ClientUploadHandler_f97aa6c64367fa259c5bc0567239ef24
}
