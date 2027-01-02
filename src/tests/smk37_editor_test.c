/* SPDX-License-Identifier: GPL-3.0-only */
/* Exercise SMK-37 SysEx and persistence with simulated USB and NOR flash. */
#define TEST_ELITE_EDITOR
#define EDITOR_TEST_NO_MAIN
#define FELUCCA_VERSION "SiZhu Elite 053"
#define SIZHU_RELEASE 1
#define FELUCCA_CPU2 0
#include "editor_test.c"

static void put32(uint8_t *p, uint32_t x)
{
    for (int i = 0; i < 5; ++i) p[i] = (x >> (7 * i)) & 127u;
}

static int roundtrip(uint8_t id, const uint8_t *raw, uint32_t len)
{
    uint8_t a[320] = {0, id};
    put32(a+2, len);
    put32(a+7, st_crc32(raw, len));
    if (request(ED_BACKUP_PUT, a, 12) != 9 || host_wire[7]) return 0;
    for (uint32_t off = 0; off < len; off += 256) {
        a[0] = 1;
        put32(a+2, off);
        if (request(ED_BACKUP_PUT, a, 7 + pack7(raw+off, 256, a+7)) != 9 || host_wire[7]) return 0;
    }
    a[0] = 2;
    if (request(ED_BACKUP_PUT, a, 2) != 9 || host_wire[7]) return 0;
    if (!request(ED_BACKUP_LIST, NULL, 0) || host_wire[6]) return 0;
    for (uint32_t off = 0; off < len; off += 256) {
        uint8_t block[256], get[8] = {id,0,0,0,0,0,0,2};
        put32(get+1, off);
        uint32_t n = request(ED_BACKUP_GET, get, sizeof get);
        if (n < 15 || host_wire[6] || ed_unpack7(host_wire+14,n-15,block,256) != 256 ||
            memcmp(raw+off,block,256)) return 0;
    }
    return 1;
}

int main(void)
{
    reset();
    memset(smk_nor, 0xA5, sizeof smk_nor);
    persist_boot();
    int bad = check("foreign store stays untouched until confirmed", !flash_ok && smk_needs_init && smk_nor[FL_APP_END]==0xA5);
    fail_read = SMK_OWNER;
    persist_boot();
    bad += check("owner read error refuses initialization", !flash_ok && !smk_needs_init && smk_initialize());
    fail_read = 0;
    persist_boot();
    fail_at = FL_APP_END+4096;
    bad += check("interrupted erase cannot claim storage", smk_initialize() && !smk_owner_status());
    fail_at = 0;
    fail_program = SMK_OWNER;
    bad += check("failed owner write stays unowned", smk_initialize() && !smk_owner_status());
    fail_program = 0;
    bad += check("explicit initialization verifies ownership", !smk_initialize() && smk_owner_status()==1 && smk_initialize());
    persist_boot();
    bad += check("valid store, OTA and factory data intact", flash_ok && smk_nor[OTA_AREA]==0xA5 &&
        smk_nor[0xC1000]==0xA5 && smk_nor[SMK_SAMPLES]==0xA5);
    bad += project_transport() + live_sync() + song_protocol() + user_preset_roundtrip();
    reset();
    uint32_t n = request(ED_INFO, NULL, 0);
    bad += check("SMK storage, WATCH and transport", n > 25 && !strcmp((char *)host_wire+5,FELUCCA_VERSION)
        && !memcmp(host_wire+n-7,(uint8_t[]){0x37,2,2,0x58,1,82},6));
    bad += check("two 80 KiB sample slots", request(ED_SMP_INFO,NULL,0)>8 && host_wire[5]==2 && host_wire[6]==80);
    uint8_t a[12] = {0,0x37};
    bad += check("unknown marker, missing consent and empty erase do not touch samples",
        !request(ED_SMP_BEGIN,a,1) && request(ED_SMP_BEGIN,a,2)==8 && host_wire[6] &&
        request(ED_SMP_ERASE,a,1)==8 && host_wire[6] && !host_erases && !host_writes);
    memcpy(smk_nor+SMK_STOCK_MARK+4088,"usrdata",8);
    a[0]=2;
    bad += check("USR3 rejected", !request(ED_SMP_BEGIN,a,2) && !host_erases);
    a[0]=1;
    bad += check("USR2 releases stock marker on explicit upload", request(ED_SMP_BEGIN,a,2)==8 &&
        !host_wire[6] && host_erases==1 && smk_nor[SMK_STOCK_MARK+4088]==255);
    a[0]=0;
    bad += check("preset save",request(ED_UP_STORE,a,1)==8 && !host_wire[6] && up_used(0));
    song.g[G_BPM] = 123;
    request(ED_BACKUP_LIST, NULL, 0);
    static uint8_t raw[3840];
    memcpy(raw, ED_BK_RAW, sizeof raw);
    song.g[G_BPM] = 89;
    for (uint8_t id = 2; id <= 5; ++id)
        bad += check("write/read persistent slot without changing music", roundtrip(id,raw,sizeof raw) && song.g[G_BPM]==89);
    bad += check("push and pull live project", roundtrip(0,raw,sizeof raw) && song.g[G_BPM]==123);
    reset();
    persist_boot();
    bad += check("reboot retains all four slots and preset", up_used(0) && project_used(0) && project_used(1) &&
      project_used(2) && project_used(3) && !memcmp(&proj_slot[0],raw,sizeof raw));
    fail_program = st_sector(OBJ_PROJECT0,1);
    bad += check("failed commit keeps previous copy", st_save(OBJ_PROJECT0,raw,sizeof raw)!=0);
    fail_program = 0;
    reset();
    persist_boot();
    bad += check("previous project still readable", !memcmp(&proj_slot[0],raw,sizeof raw));
    ui_prefs &= ~PREF_RESTORE_OFF;
    settings.lowcut = 2;
    settings_save();
    bad += check("settings committed", !persist_pending && persist_saved.lowcut==2);
    autosave_boot(1);
    song.g[G_BPM] = 157;
    fm1_ms += AS_POLL_MS+1;
    autosave_poll();
    fm1_ms += AS_IDLE_MS+AS_GAP_MS+1;
    autosave_poll();
    reset();
    settings.lowcut = 0;
    memset(&persist_saved, 0, sizeof persist_saved);
    persist_boot();
    bad += check("reboot restores settings and autosaved tempo", settings.lowcut==2 && autosave_boot(1) && song.g[G_BPM]==157);
    return bad != 0;
}
