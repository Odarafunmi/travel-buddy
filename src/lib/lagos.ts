import { decodePath, insidePolygon } from './geo'
import type { LatLng } from './types'

/**
 * Lagos State with a 500 m margin, so stops that sit right on the Ogun border still count.
 * Encoded from data/lagos-boundary.geojson (GRID3 Nigeria, CC BY 4.0).
 */
const SERVICE_AREA = decodePath(
  "wllf@sfmO{PcDwIeNgQi~CtMqw@zg@cj@a@{fD_Eub@uh@az@oI{nAtp@{cDxTud@~`@ud@wT_f@eAa`Ba`AdAwd@qRmUih@yCmhAuS_d@a_@ySeUmAq}CrVsPyFmGkPYu}DyGyTz@_d@pGeVkX{UuDiS`QgXuCwdAdLab@`PiKhm@g@EiaNjD}~@sC}vAj^swArTkWmh@qxAVcz@uR{]kJkq@{AkbAgNybAYmg@vJiVC{RcKiYa@gZePkSuTucAgdA{q@q[i`@sHqVzC_d@gi@gAqThLma@uG_n@xG_]bKwJfVaWxFe`AsJe}@agAwO{HsSy\\mQgLki@wlAw_@eL_dAu{@k~F{Cih@ei@w`BqfAe[nB{`AaMcToWcJwYm@iZxMwo@|^qj@th@ig@jT}hApNkUvIac@jVm]sCsYnWyaA[{cAeGsUnEuUvL_Ld~@wQxMsXlRyKxPE`Qgq@dm@}h@dHy\\oGwi@pHwOm@uWfF_OgMoeIwmA`PgEhV{MpJs{@wDkIpNkN~Dez@\\c]a`@}DeN~CgQ`v@u_Ac_@wH{J_VQesj@vDyd@iIka@^aoJzFwSF_hSfHysHgb@owDw^qhFdIuU~n@yShQgtSbGiR|dAej@ff@|PdsAiMlMnE|JbMpUr@xhAvhAtD`[rL`SfJvf@q@pNuGzKjNvAfr@l^rKvM~h@iVrpAaAbx@uLns@qs@bTgEhHo_BkLap@x@yN~HgK~^kPtt@_BnJoYqCwSoqAi[q]qk@}a@cXsNud@_Diq@_d@{`Aef@yj@qz@q`BTiTfr@eyAaTg{Bv[shAlbDsyBrgApIbbBpi@by@zv@x}@|kBdHheAvi@`jAlDdSdr@fo@zRzk@z\\kRt`AsGrE}G|Ii{@dh@cmAzDgi@hQeRwHikA`D_o@ff@on@lx@{XzEaHhJ_|@dg@kYfUsg@c[iF}KoH{\\ynAtCeXaBye@pb@kj@|YepB}b@ix@dSeu@{Pi{CpEuNtmAc|AxU}HdeEjHr`Ch\\hvBdQdMtG|E~PgOx{@ch@zfJuL`rE_w@|cL}v@bvGyYfkD_Kha@o\\dyDoOfo@kw@zwKue@|~Eap@xjNoA`wCqHlhAfArrItMtxCvu@tyKzKjlGbD|wQhJxlNlFd`@oDjz@|GnZ|Aj}@_Pfo@dG|bCeW`l@jd@daCvNpNxpAhQbI|G|CjNvDffGkSz{CcKz|MvF`oGaDdoEtHvrBvY~oWCtyDxJ|}Af@j`LlQjvNxDzRfDzjCpLrwBpJnn@rBdhA~a@~yFPjd@f[lrDaBfm@mH`LkKlDyeF{H_{BlMetAwAgtAzC",
)

export const inLagos = (at: LatLng) => insidePolygon(at, SERVICE_AREA)

/** Where the map opens: the first corridor, Ketu to Ikorodu. */
export const HOME_VIEW: LatLng[] = [
  [6.585, 3.372],
  [6.64, 3.53],
]

/** South-west and north-east corners of Lagos State. */
export const LAGOS_BOX: [LatLng, LatLng] = [
  [6.36, 2.69],
  [6.72, 4.37],
]

/** Places people often type that are outside the state, so the answer can be clear about why. */
export const OUTSIDE: Record<string, string> = {
  Mowe: 'Ogun State', Ibafo: 'Ogun State', Magboro: 'Ogun State', Arepo: 'Ogun State', 'Sango Ota': 'Ogun State', Ota: 'Ogun State',
  Ifo: 'Ogun State', Akute: 'Ogun State', Sagamu: 'Ogun State', Shagamu: 'Ogun State', Abeokuta: 'Ogun State', 'Ijebu Ode': 'Ogun State',
  Redemption: 'Ogun State', Ibadan: 'Oyo State', Ogbomosho: 'Oyo State', Ilorin: 'Kwara State', Akure: 'Ondo State', Ondo: 'Ondo State',
  Osogbo: 'Osun State', 'Ile Ife': 'Osun State', Ilesa: 'Osun State', 'Ado Ekiti': 'Ekiti State', 'Benin City': 'Edo State', Asaba: 'Delta State',
  Warri: 'Delta State', Onitsha: 'Anambra State', Awka: 'Anambra State', Enugu: 'Enugu State', Owerri: 'Imo State', Aba: 'Abia State',
  Umuahia: 'Abia State', 'Port Harcourt': 'Rivers State', Uyo: 'Akwa Ibom State', Calabar: 'Cross River State', Abuja: 'the FCT', Lokoja: 'Kogi State',
  Kaduna: 'Kaduna State', Kano: 'Kano State', Jos: 'Plateau State', Cotonou: 'Benin Republic', Accra: 'Ghana',
}
