"""Production JavaScript / DOM on synthetic authenticated API responses; no actual meter or user records."""
import json,re,time,os,io,zipfile
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import expect, sync_playwright
ROOT=Path(__file__).resolve().parents[1]
PUB=ROOT/'public'
def render_php(text,lang):
    text=re.sub(r'^<\?php.*?\?>','',text,count=1,flags=re.S)
    text=re.sub(r'<\?php if\(demo_active\(\)\):\?>.*?<\?php endif;\?>','',text,flags=re.S)
    values={'e(hp_release_version())':'1.1.0','planner_client_defaults_json()':json.dumps({**json.loads((ROOT/'private/defaults.json').read_text()),'property':{**json.loads((ROOT/'private/defaults.json').read_text())['property'],'tariff':{**json.loads((ROOT/'private/defaults.json').read_text())['property']['tariff'],'year':2026}}},ensure_ascii=False),"$language==='sv'?'sv':'en-GB'":'sv' if lang=='sv' else 'en-GB',"$language==='sv'?'Energiplanerare':'Energy Planner'":'Energiplanerare' if lang=='sv' else 'Energy Planner','e($language)':lang,"e($_SESSION['schedule_ui_nonce'])":'synthetic-session','e(csrf())':'synthetic-csrf',"e((string)$_SESSION['email'])":'demo@example.test'}
    text=re.sub(r'<\?=(.*?)\?>',lambda m:values.get(m.group(1).strip(),''),text,flags=re.S)
    return re.sub(r'<\?php.*?\?>','',text,flags=re.S)
def exercise(browser,lang):
    page=browser.new_page(viewport={'width':1400,'height':1000},device_scale_factor=1,ignore_https_errors=True)
    errors=[];page.on('pageerror',lambda e: errors.append(str(e)))
    dictionary=json.loads((PUB/'translations.json').read_text())
    room={'id':'r1','name':'Kök','length':4,'width':4,'height':2.4,'doors':1,'windows':2,'airChanges':0.5,'notes':'Old notes'}
    prop={'id':1,'name':'Fixture home','rooms':[room],'energy':{'status':'empty','revision':0},'categories':{'revision':1,'categories':[{'id':'kitchen','sv':'Kök','en':'Kitchen'}],'assignments':{'d'*32:'kitchen'}}}
    state={'connected':False,'rows':[{'id':'d'*32,'name':'Dishwasher','roomId':'r1','room':'Kök','status':'inactive','source':'planner','phase':'Unknown','rated_w':1450,'group_number':'','category':{'id':'kitchen','sv':'Kök','en':'Kitchen'}}],'rev':0}
    def serve(route):
        u=urlparse(route.request.url);name=u.path.split('/')[-1]
        if u.hostname!='127.0.0.1':return route.abort()
        if name=='translations.php':return route.fulfill(content_type='application/javascript',body='window.HP_TRANSLATIONS='+json.dumps(dictionary,ensure_ascii=False)+';')
        if name=='api.php':
            x=route.request.post_data_json; action=x['action']
            if action=='list':body={'properties':[prop],'configs':[],'backups':[]}
            elif action=='category_save':
                assert x['revision']==prop['categories']['revision'] and x['id']=='kitchen'
                prop['categories']['categories'][0].update(sv=x['sv'],en=x['en'],emoji=x['emoji'])
                prop['categories']['revision']+=1
                body={'state':prop['categories']}
            elif action=='category_list':body={'state':prop['categories']}
            elif action=='measurement_list':body={'datasets':[]}
            elif action=='language_set':body={'language':x['language']}
            elif action=='room_upsert':
                prop['rooms']=[x['room']];body={'rooms':prop['rooms']}
            elif action=='hw_status':body={'connected':state['connected'],'source':'local' if state['connected'] else None}
            elif action=='hw_connect':
                assert x['code']=='a'*32;state['connected']=True;body={'connected':True}
            elif action=='hw_disconnect':state['connected']=False;body={'connected':False}
            elif action=='hw_live':
                now=time.time();record={'power_w':4100,'power_l1_w':1650,'power_l2_w':800,'power_l3_w':1650,'current_l1_a':7.2,'current_l2_a':3.5,'current_l3_a':7.2,'voltage_l1_v':230,'voltage_l2_v':230,'voltage_l3_v':230}
                body={'status':'live','latest':{'t':now,**record},'history':[{'t':now-i*5,**record} for i in range(179,-1,-1)]}
            elif action=='hw_export_start':
                assert x['seconds']==10 and x['start']<=x['end'];body={'job':'b'*32,'state':'running'}
            elif action=='hw_export_status':body={'state':'ready','count':3}
            elif action=='hw_export_download':
                z=io.BytesIO()
                with zipfile.ZipFile(z,'w') as archive:archive.writestr('homewizard.csv','timestamp,power\nfixture,123\n')
                return route.fulfill(content_type='application/zip',body=z.getvalue())
            elif action=='hw_register':body={'rows':state['rows'],'rooms':prop['rooms'],'revision':state['rev']}
            elif action=='hw_phase_summary':
                now=time.time();body={'state':'ready','stats':[{'count':50,'avg':3.2,'max':7.2} for _ in range(3)],'first':now-500,'last':now,'current':{'t':now,'current_l1_a':7.2,'current_l2_a':3.5,'current_l3_a':7.2}}
            elif action=='hw_set_group':
                r=state['rows'][0];assert x['expected_group_number']==r['group_number'];r['group_number']=x['group_number'];state['rev']+=1;body={'id':r['id'],'group_number':r['group_number']}
            elif action=='hw_verify_phase':
                r=state['rows'][0];assert x['expected_phase']==r['phase'] and x['after']>x['before'];r['phase']=x['phase'];r['verification']={'phase':r['phase'],'confirmed_at':time.time()};state['rev']+=1;body={'id':r['id'],'phase':r['phase'],'verification':r['verification']}
            elif action=='hw_set_phase':
                r=state['rows'][0];assert x['id']==r['id'] and x['expected_phase']==r['phase'];r['phase']=x['phase'];state['rev']+=1;body={'id':r['id'],'phase':r['phase'],'revision':state['rev']}
            else:body={}
            return route.fulfill(content_type='application/json',body=json.dumps(body))
        p=PUB/name
        if not p.is_file():return route.fulfill(status=404,body='Not found')
        if name=='dashboard.php':return route.fulfill(content_type='text/html',body=render_php(p.read_text(),lang))
        return route.fulfill(path=p)
    page.route('**/*',serve)
    page.goto('https://127.0.0.1/priv/energyplanner/dashboard.php')
    page.wait_for_function("window.EnergyHomeWizardScope?.().ready",timeout=15000)
    assert page.title()==('Energiplanerare' if lang=='sv' else 'Energy Planner')+' v1.1.0 — '+('Energihantering och analys för fastigheter' if lang=='sv' else 'Property energy management and analysis'),page.title()
    assert not re.search(r'v0\.5\.1(?![0-9])',page.locator('body').inner_text())
    assert page.locator('[data-view-target="daily"]').get_attribute('aria-current')=='page'
    # Initial open sections: actual disclosure state and content visibility.
    frame=page.frame_locator('#dailyFrame')
    frame.locator('#hourlyTemperaturePanel .ep-section-toggle[aria-expanded=true]').wait_for()
    assert frame.locator('#chart').is_visible()
    assert frame.locator('#range option').evaluate_all('(xs)=>xs.map(x=>x.value)')==['future','past','all','mtd','previous_month']
    assert not frame.locator('#showHwHourly').is_checked()
    assert not frame.locator('#hwHourlyLegend').is_visible()
    daily_help=frame.locator('a[data-doc-link="daily-period"]').first
    assert daily_help.inner_text()=='?'
    assert daily_help.get_attribute('href').endswith('#'+lang+'-daily-period')
    assert daily_help.get_attribute('target')=='_blank'

    assert not page.locator('#scheduleGraphic').evaluate('(el)=>el.open')
    page.locator('[data-view-target="temperature"]').click()
    assert page.locator('#dailyTemperaturePanel .ep-section-toggle').get_attribute('aria-expanded')=='true'
    assert page.locator('#temperatureMatrix').is_visible()
    page.locator('[data-view-target="comparison"]').click()
    assert page.locator('#view-comparison .ep-analysis-panel .ep-section-toggle').first.get_attribute('aria-expanded')=='true'
    page.locator('[data-view-target="review"]').click()
    assert page.locator('#reviewSummaryPanel .ep-section-toggle').get_attribute('aria-expanded')=='true'
    assert page.locator('#reviewDetailsPanel .ep-section-toggle').get_attribute('aria-expanded')=='false'
    assert page.locator('#reviewSummaryPanel .ep-review-summary').is_visible()
    assert not page.locator('#reviewFindingType').is_visible()
    page.locator('#reviewDetailsPanel .ep-section-toggle').click()
    assert page.locator('#reviewFindingType').is_visible()
    page.locator('#reviewDetailsPanel .ep-section-toggle').click()
    # Existing room notes are editor-only; can edit and persist through normal API.
    page.locator('[data-view-target="spaces"]').click()
    assert page.locator('.space-register-panel .ep-section-toggle').first.get_attribute('aria-expanded')=='true'
    assert page.locator('#view-spaces .space-table .space-row').count()==1
    assert page.locator('#view-spaces .space-row td').count()==4
    page.locator('#spaceSearch').fill('nosuchspace')
    assert page.locator('#view-spaces .space-row').count()==0
    page.locator('#spaceSearch').fill('')
    page.locator('#view-spaces [data-room-action="edit"]').click()
    assert page.locator('#roomLocationGroup').input_value()==''
    page.locator('#roomLocationGroup').fill('Bottenvåning')
    page.locator('#roomNotesSection summary').click()
    assert page.locator('#roomNotes').input_value()=='Old notes'
    page.locator('#roomNotes').fill('Line 1\nLine 2')
    page.locator('#roomSave').click()
    page.wait_for_function("!document.getElementById('roomDialog').open")
    assert prop['rooms'][0]['notes']=='Line 1\nLine 2'
    assert prop['rooms'][0]['locationGroup']=='Bottenvåning'
    assert 'Bottenvåning' in page.locator('#roomList').inner_text()
    page.set_viewport_size({'width':390,'height':844})
    assert page.locator('#spaceSortField').is_visible()
    page.locator('#view-spaces [data-room-action="edit"]').first.click()
    assert page.locator('#roomDialog').is_visible()
    bounds=page.locator('#roomDialog').bounding_box()
    assert bounds and bounds['width']>=380
    page.locator('#roomCancel').click()
    page.set_viewport_size({'width':1400,'height':1000})

    page.locator('[data-view-target="hw-live"]').click()
    assert page.locator('#hwLivePanel .ep-section-toggle').first.get_attribute('aria-expanded')=='true'
    assert page.locator('#hwLivePanel canvas').is_visible()
    assert page.locator('#hwLivePanel canvas').bounding_box()['height']>0
    connect='Anslut till HomeWizard' if lang=='sv' else 'Connect to HomeWizard'
    page.get_by_role('button',name=connect,exact=True).click()
    page.locator('#view-hw-live input[type=password]').fill('a'*32)
    page.locator('#view-hw-live').get_by_role('button',name='Anslut' if lang=='sv' else 'Connect',exact=True).click()
    page.wait_for_function("document.querySelector('#view-hw-live .hw-metric strong')?.textContent.includes('650')")
    page.wait_for_function("document.querySelector('#view-hw-live .hw-phase-history')?.textContent.includes('7')")
    assert page.locator('#view-hw-live .hw-metric').count()==4
    assert page.locator('#view-hw-live .hw-phase-details').count()==3
    assert page.locator('#view-hw-live .hw-summary-note').count()==1
    assert page.locator('#view-hw-live .hw-metric').nth(3).locator('.hw-phase-details').count()==0
    page.locator('#view-hw-live button[data-mode="A"]').click()
    assert '7' in page.locator('#view-hw-live .hw-metric strong').first.inner_text()
    page.locator('#view-hw-live').get_by_role('button',name='Capture baseline' if lang=='en' else 'Spara baslinje').click()
    assert 'Δ' in page.locator('#view-hw-live .hw-metric small').first.inner_text()
    page.locator('#view-hw-live .hw-legend').first.click()
    assert page.locator('#view-hw-live .hw-legend').first.get_attribute('aria-pressed')=='false'
    page.get_by_role('button',name='Export data' if lang=='en' else 'Exportera data',exact=True).click()
    with page.expect_download() as download:
        page.get_by_role('button',name='Export ZIP' if lang=='en' else 'Exportera ZIP',exact=True).click()
    assert download.value.suggested_filename.endswith('-10s.zip')
    if lang=='en':page.screenshot(path='/tmp/energy-planner-live.png')
    page.locator('[data-view-target="categories"]').click()
    assert page.locator('.ep-category-panel .ep-section-toggle').first.get_attribute('aria-expanded')=='true'
    assert 'Fixture home' not in page.locator('.ep-category-panel h3').inner_text()
    page.wait_for_function("document.querySelector('#view-categories .ep-category-list')?.textContent.includes('"+('Kök' if lang=='sv' else 'Kitchen')+"')")
    # The cached category names are visible immediately, while activation is
    # still refreshing category_list and deliberately disabling edit controls.
    # Wait for the successful response to be rendered, then require availability.
    expect(page.locator('#view-categories .ep-category-status')).to_have_text(
        'Kategorier uppdaterade.' if lang=='sv' else 'Categories refreshed.', timeout=15000)
    expect(page.get_by_role('button',name='Lägg till kategori' if lang=='sv' else 'Add category',exact=True)).to_be_enabled(timeout=15000)
    catrow=page.locator('#view-categories .ep-category-row').first
    assert catrow.locator('.ep-category-emoji').inner_text()=='🍳'
    toggle=catrow.locator('.ep-category-toggle')
    assert toggle.get_attribute('aria-expanded')=='false'
    toggle.click()
    assert toggle.get_attribute('aria-expanded')=='true' and catrow.locator('.ep-category-members').is_visible()
    toggle.click()
    assert not catrow.locator('.ep-category-members').is_visible()
    catrow.get_by_role('button',name='Redigera' if lang=='sv' else 'Edit',exact=True).click()
    selector=page.locator('#categoryEmoji')
    assert selector.input_value()=='🍳' and selector.locator('option').count()==32
    selector.select_option('🥘')
    page.get_by_role('button',name='Spara kategori' if lang=='sv' else 'Save category',exact=True).click()
    page.wait_for_function("document.querySelector('.ep-category-row .ep-category-emoji')?.textContent==='🥘'")
    assert prop['categories']['categories'][0]['emoji']=='🥘'

    page.locator('[data-view-target="hw-register"]').click()
    assert page.locator('#hwRegisterPanel .ep-section-toggle').first.get_attribute('aria-expanded')=='true'
    assert page.get_by_role('button',name='Lägg till övervakad apparat' if lang=='sv' else 'Add monitor-only appliance').count()==0
    page.wait_for_function("document.querySelector('#view-hw-register tbody')?.textContent.includes('Dishwasher')")
    row=page.locator('#view-hw-register tbody tr').first
    assert row.locator('select').count()==1
    assert row.get_by_role('button',name='Spara' if lang=='sv' else 'Save',exact=True).count()==0
    row.locator('select').select_option('L3')
    page.wait_for_function("document.querySelector('#view-hw-register tbody select')?.value==='L3'")
    for _ in range(50):
        if state['rows'][0]['phase']=='L3':break
        page.wait_for_timeout(100)
    assert state['rows'][0]['phase']=='L3' and state['rows'][0]['source']=='planner'
    assert 'Kök' in page.locator('#view-hw-register tbody').inner_text()
    assert row.locator('td').count()==6
    assert row.locator('td').nth(4).inner_text().endswith(' W')
    assert page.locator('#view-hw-register .hw-metric').count()==0
    assert page.locator('#view-hw-register .hw-summary-note').count()==0
    group=row.locator('input[data-group-id]');group.fill('07');group.press('Tab')
    page.wait_for_function("document.querySelector('[data-group-id]')?.value==='07' && !document.querySelector('[data-group-id]')?.disabled")
    assert state['rows'][0]['group_number']=='07'
    with page.expect_download() as download:
        page.locator('#view-hw-register').get_by_role('button',name='Exportera CSV' if lang=='sv' else 'Export CSV',exact=True).click()
    assert download.value.suggested_filename=='apparat-och-fasregister.csv'
    page.locator('#view-hw-register').get_by_role('button',name='Verifiera fas' if lang=='sv' else 'Verify phase',exact=True).click()
    modal=page.locator('.hw-verify-dialog');assert modal.is_visible()
    modal.locator('select').first.select_option('d'*32)
    modal.get_by_role('button',name='Spara baslinje' if lang=='sv' else 'Capture baseline',exact=True).click()
    modal.get_by_role('button',name='Mät igen' if lang=='sv' else 'Measure again',exact=True).click()
    modal.locator('select').last.select_option('L2')
    modal.get_by_role('button',name='Bekräfta och spara' if lang=='sv' else 'Confirm and save',exact=True).click()
    modal.wait_for(state='detached')
    assert state['rows'][0]['phase']=='L2'
    if lang=='en':page.screenshot(path='/tmp/energy-planner-register.png')
    page.locator('[data-view-target="hw-live"]').click()
    for toggle in page.locator('#view-hw-live .ep-section-toggle[aria-expanded=false]').all():
        if toggle.is_visible():toggle.click()
    page.wait_for_function("document.querySelectorAll('#view-hw-live .hw-phase-rating')[1]?.textContent.startsWith('1 ')")
    assert '450' in page.locator('#view-hw-live .hw-phase-rating').nth(1).inner_text()
    assert page.locator('#view-hw-live .hw-phase-rating').first.inner_text().startswith('0 ')
    # Valid monitor IDs and model invariants: changing notes leaves quantified model untouched.
    page.evaluate("()=>{let s=configurationSnapshot();s.data=[base('Fixture','active','resistance',{modelKind:'thermal',power:1000,loss:35,mass:.4,roomId:'r1',scheduleBackground:{enabled:true,temp:16},periodsEnabled:false,periods:[]})];applyConfiguration(s)}")
    a=page.evaluate("()=>({id:configurationSnapshot().data[0].monitorId,annual:sum(calc(data[0]))})")
    page.evaluate("()=>{const s=configurationSnapshot();s.rooms[0].notes='changed';applyConfiguration(s)}")
    b=page.evaluate("()=>({id:configurationSnapshot().data[0].monitorId,annual:sum(calc(data[0]))})")
    assert a==b and re.fullmatch('[a-f0-9]{32}',a['id'])
    # Contextual aid follows dynamic fields, preserves values and is bilingual.
    page.wait_for_function("document.querySelector('[data-k=standbyWatts]')?.closest('label')?.querySelector('a[data-doc-link=sources-standby]')")
    control=page.locator('[data-k="standbyWatts"]').first
    help_link=control.locator('xpath=..').locator('a[data-doc-link="sources-standby"]')
    assert help_link.count()==1 and help_link.inner_text()=='?'
    assert help_link.get_attribute('href').endswith('#'+lang+'-sources-standby')
    assert help_link.get_attribute('target')=='_blank'
    assert control.get_attribute('aria-labelledby')
    assert page.locator('#sections button a[data-doc-link]').count()==0
    assert page.locator('#sections a.ws-help').evaluate_all('(xs)=>xs.every(x=>x.textContent==="?")')

    # Daily chart and editable schedule share one view; the weekday is independent.
    page.locator('[data-view-target="daily"]').click()
    frame=page.frame_locator('#dailyFrame')
    frame.locator('#range').wait_for(state='attached')
    frame.locator('.ep-section-toggle').first.wait_for(state='attached')
    for toggle in frame.locator('.ep-section-toggle[aria-expanded=false]').all():
        if toggle.is_visible():toggle.click()
    assert page.locator('#view-daily>#scheduleGraphic').count()==1
    assert page.locator('[data-view-target="schedules"]').count()==0
    schedule=page.locator('#scheduleGraphic')
    assert not schedule.evaluate('(el)=>el.open')
    schedule.locator('summary').click()
    assert schedule.evaluate('(el)=>el.open')
    assert page.locator('#scheduleDay option').evaluate_all('(opts)=>opts.map(o=>o.value)')==['-1','0','1','2','3','4','5','6']
    assert page.locator('#scheduleDay').input_value()==str(page.evaluate('()=>scheduleWeekday(stockholmScheduleDate())'))
    baseline=page.evaluate('()=>JSON.stringify(configurationSnapshot())')
    for control in ('dailyScheduleDate','dailyShowSchedule','resetDefaults','update'):
        assert frame.locator('#'+control).count()==0
    assert not frame.locator('#retryData').is_visible()
    page.locator('#scheduleDay').select_option('-1')
    frame.locator('#range').select_option('future')
    assert page.locator('#scheduleDay').input_value()=='-1'
    frame.locator('#range').select_option('previous_month')
    assert page.locator('#scheduleDay').input_value()=='-1'
    frame.locator('#range').select_option('mtd')
    assert page.locator('#scheduleDay').input_value()=='-1'
    frame.locator('#range').select_option('future')
    frame.locator('#showHwHourly').check()
    assert frame.locator('#hwHourlyLegend').is_visible()
    assert not frame.locator('#sourceLegend').is_visible()
    assert not frame.locator('#applianceCostLegend').is_visible()
    assert not frame.locator('#tempLegend').is_visible()
    assert not frame.locator('#totalPriceLegend').is_visible()
    assert not frame.locator('#spotPriceLegend').is_visible()
    assert not frame.locator('#metrics').is_visible()
    assert ('Modellerad totalförbrukning för apparater' if lang=='sv' else 'Modelled appliances total') in frame.locator('#hwHourlyLegend').inner_text()
    frame.locator('#showHwHourly').uncheck()
    assert not frame.locator('#hwHourlyLegend').is_visible()
    assert frame.locator('#applianceCostLegend').is_visible()
    assert frame.locator('#tempLegend').is_visible()
    assert frame.locator('#spotPriceLegend').is_visible()
    assert schedule.locator('.week-track').count()==1
    page.locator('#scheduleDay').select_option('1')
    assert schedule.locator('.edit-track').count()==1
    schedule.locator('summary').click()
    assert not schedule.evaluate('(el)=>el.open')
    schedule.locator('summary').click()
    assert schedule.evaluate('(el)=>el.open')
    assert page.evaluate('()=>JSON.stringify(configurationSnapshot())')==baseline
    frame.locator('#dailyInputs summary').click()
    frame.locator('#openProperties').click()
    assert page.locator('[data-view-target="properties"]').get_attribute('aria-current')=='page'
    assert page.locator('#reset').count()==0
    page.locator('[data-view-target="overview"]').click()
    assert page.locator('#monthlyChartPanel .ep-section-toggle').first.get_attribute('aria-expanded')=='true'
    assert page.locator('#chart').is_visible()
    page.locator('#monthlyConsumption .ep-section-toggle').click()
    baseline=page.evaluate('()=>JSON.stringify(configurationSnapshot())')
    page.locator('#chartLegend button').first.click()
    assert page.locator('#chartLegend button').first.get_attribute('aria-pressed')=='false'
    assert page.evaluate('()=>JSON.stringify(configurationSnapshot())')==baseline
    page.locator('#chartLegend button').first.click()
    assert page.locator('#chartLegend button').first.get_attribute('aria-pressed')=='true'
    # Monthly overview combines both panels. All display controls start unchecked
    # and operate solely on cached model results, without editing the configuration.
    page.evaluate('''()=>{const s=configurationSnapshot();const a=s.data[0];a.name='Zeta';
      s.data.push({...structuredClone(a),monitorId:crypto.randomUUID().replaceAll('-',''),name:'Alpha',scale:50},
                  {...structuredClone(a),monitorId:crypto.randomUUID().replaceAll('-',''),name:'Inactive fixture',status:'inactive'});
      applyConfiguration(s);}''')
    assert page.locator('#view-overview #monthlyConsumption #table').count()==1
    assert page.locator('[data-view-target="consumption"]').count()==0
    assert page.locator('#monthlyShowTotal').is_checked()
    assert page.locator('#table th[aria-sort="descending"] button').get_attribute('data-monthly-sort')=='13'
    assert page.locator('#chart .monthly-total-area').count()==1
    assert not page.locator('#monthlyShowInactive').is_checked()
    assert page.locator('#table tr[data-monthly-appliance]').count()==2
    total=page.locator('#table tr.total').inner_text()
    snapshot=page.evaluate('()=>JSON.stringify(configurationSnapshot())')
    expected=page.evaluate('()=>monthlyModelledTotals(data.map(r=>({a:calc(r)}))).map(fmt)')
    assert page.locator('#table tr.total td').all_inner_texts()[1:13]==expected
    page.locator('#monthlyShowTotal').check()
    monthly_total_area=page.locator('#chart .monthly-total-area')
    assert monthly_total_area.count()==1
    shaded_points=monthly_total_area.get_attribute('points')
    page.locator('#chartLegend button').first.click()
    assert monthly_total_area.get_attribute('points')!=shaded_points
    expected_visible=page.evaluate('()=>fmt(sum(monthlyModelledTotals(monthlyChartSeries().filter(s=>!s.hidden))))+" kWh"')
    assert page.locator('#metrics .metric b').first.inner_text()==expected_visible
    assert page.locator('#table tr.total').inner_text()!=total
    assert page.locator('#table tr.monthly-excluded').count()==1
    assert page.locator('#chartLegend button[aria-pressed="false"]').count()==1
    page.locator('#chartLegend button[aria-pressed="false"]').click()
    assert page.locator('#table tr.monthly-excluded').count()==0
    page.locator('#monthlyShowInactive').check()
    assert page.locator('#table tr[data-monthly-appliance]').count()==3
    page.locator('#table [data-monthly-sort="0"]').click()
    assert page.locator('#table tr[data-monthly-appliance]').first.get_attribute('data-monthly-appliance')=='1'
    page.locator('#table [data-monthly-sort="0"]').click()
    assert page.locator('#table tr[data-monthly-appliance]').first.get_attribute('data-monthly-appliance')=='0'
    page.locator('#table [data-monthly-sort="13"]').click()
    assert page.locator('#table tr[data-monthly-appliance]').last.get_attribute('data-monthly-appliance')=='2'
    assert page.locator('#table tr.total').inner_text()==total
    assert page.evaluate('()=>JSON.stringify(configurationSnapshot())')==snapshot
    # Appliance master-detail: real rendered widths, keyboard and pointer resizing,
    # local display preference, search/selection, responsive stacking and unchanged data.
    page.set_viewport_size({'width':2560,'height':1000})
    page.locator('[data-view-target="sources"]').click()
    explorer=page.locator('#applianceExplorer')
    editor=page.locator('#applianceEditor')
    split=page.locator('.ws-split-divider')
    assert split.is_visible()
    page.wait_for_function("document.querySelector('.ws-split-divider')?.hasAttribute('aria-valuenow')")
    initial=explorer.bounding_box()['width']
    area=page.locator('.ws-source-browser').bounding_box()
    view=page.locator('#view-sources').bounding_box()
    header=page.locator('.ws-top').bounding_box()
    assert area['width']>1280,area
    assert abs(area['width']-view['width'])<2,(area,view)
    assert abs(area['x']+area['width']-header['x']-header['width'])<2,(area,header)
    assert abs(initial-round(area['width']*.35))<2,(initial,area)
    right=editor.bounding_box()
    assert abs(right['x']+right['width']-header['x']-header['width'])<2,(right,header)
    assert explorer.locator('.ws-search').is_visible()
    assert explorer.locator('#applianceCategoryFilter').is_visible()
    assert explorer.locator('#addSource').is_visible()
    assert editor.bounding_box()['x']>=explorer.bounding_box()['x']+initial
    split.focus()
    page.keyboard.press('ArrowRight')
    assert abs(explorer.bounding_box()['width']-initial-10)<2
    b=split.bounding_box()
    page.mouse.move(b['x']+b['width']/2,b['y']+b['height']/2)
    page.mouse.down()
    page.mouse.move(b['x']+b['width']/2+30,b['y']+b['height']/2,steps=4)
    page.mouse.up()
    wide=explorer.bounding_box()['width']
    assert abs(wide-initial-40)<2,wide
    assert page.evaluate("JSON.parse(localStorage.getItem('energy-workspace-v1')).applianceExplorerWidth")==round(wide)
    assert page.evaluate("getComputedStyle(document.querySelector('.ws-tree')).overflowY")=='auto'
    assert page.evaluate("getComputedStyle(document.querySelector('#applianceEditor')).overflowY")=='auto'
    explorer.locator('.ws-search').fill('Alpha')
    assert explorer.locator('.ws-source-item').count()==1
    selected_panel=editor.locator('#sections>details:visible')
    # The General form starts collapsed unless the user has opened it previously.
    # Open it using the actual UI, rather than forcing an action on hidden fields.
    general=selected_panel.locator('[data-fold-key="General"]')
    general_toggle=general.locator('.ws-fold-toggle')
    if general_toggle.get_attribute('aria-expanded')=='false':
        general_toggle.click()
    assert general_toggle.get_attribute('aria-expanded')=='true'
    general.locator('input[data-k=name]').wait_for(state='visible')
    assert general.locator('input[data-k=name]').input_value()=='Alpha'
    row=explorer.locator('.ws-source-item')
    icon=row.locator('.ws-appliance-icon')
    assert icon.count()==1 and icon.get_attribute('aria-hidden')=='true'
    assert row.locator('.ws-source-status').inner_text() in ('Active','Aktiv')
    category=general.locator('[data-appliance-category]')
    category.wait_for(state='visible')
    old_category=category.input_value()
    category.select_option('kitchen')
    assert icon.inner_text()=='🥘'
    category.select_option(old_category)
    explorer.locator('.ws-search').fill('')
    assert page.evaluate('()=>JSON.stringify(configurationSnapshot())')==snapshot
    page.set_viewport_size({'width':650,'height':1000})
    assert not split.is_visible()
    assert editor.bounding_box()['y']>=explorer.bounding_box()['y']+explorer.bounding_box()['height']
    assert page.evaluate("JSON.parse(localStorage.getItem('energy-workspace-v1')).applianceExplorerWidth")==round(wide)
    page.set_viewport_size({'width':2560,'height':1000})
    page.wait_for_function(f"Math.abs(document.querySelector('#applianceExplorer').getBoundingClientRect().width-{wide})<2")
    split.focus()
    page.keyboard.press('Enter')
    assert abs(explorer.bounding_box()['width']-initial)<2
    assert page.evaluate("!Object.hasOwn(JSON.parse(localStorage.getItem('energy-workspace-v1')),'applianceExplorerWidth')")
    assert page.evaluate('()=>JSON.stringify(configurationSnapshot())')==snapshot
    page.locator('[data-view-target="overview"]').click()
    for toggle in page.locator('#view-overview .ep-section-toggle[aria-expanded=false]').all():
        if toggle.is_visible():toggle.click()
    page.set_viewport_size({'width':650,'height':1000})
    assert page.locator('#monthlySortColumn').is_visible()
    mobile_menu=page.locator('.ws-mobile-toggle')
    assert mobile_menu.is_visible() and mobile_menu.get_attribute('aria-expanded')=='false'
    assert not page.locator('#workspaceNavigation').is_visible()
    mobile_menu.click()
    assert page.locator('#workspaceNavigation').is_visible()
    page.keyboard.press('Escape')
    assert not page.locator('#workspaceNavigation').is_visible()
    mobile_menu.click()
    page.locator('[data-view-target="spaces"]').click()
    for toggle in page.locator('#view-spaces .ep-section-toggle[aria-expanded=false]').all():
        if toggle.is_visible():toggle.click()
    assert page.locator('#view-spaces').is_visible()
    assert mobile_menu.get_attribute('aria-expanded')=='false'
    assert page.locator('#spaceSortField').is_visible()
    mobile_menu.click()
    page.locator('[data-view-target="overview"]').click()
    for toggle in page.locator('#view-overview .ep-section-toggle[aria-expanded=false]').all():
        if toggle.is_visible():toggle.click()
    assert not page.locator('#workspaceNavigation').is_visible()
    page.locator('#monthlySortColumn').select_option('0')
    page.locator('#monthlySortDirection').click()
    assert page.locator('#table tr[data-monthly-appliance]').first.get_attribute('data-monthly-appliance')=='0'
    page.locator('#monthlyShowInactive').uncheck()
    assert page.locator('#table tr[data-monthly-appliance]').count()==2
    page.locator('#monthlyShowTotal').uncheck()
    assert monthly_total_area.count()==0
    assert page.evaluate('()=>JSON.stringify(configurationSnapshot())')==snapshot
    assert not errors,errors
    page.close();print('PASS browser',lang,flush=True)
if __name__=='__main__':
    with sync_playwright() as p:
        browser=p.chromium.launch(**({'executable_path':os.environ['CHROMIUM_PATH']} if 'CHROMIUM_PATH' in os.environ else {}),headless=True,args=['--no-sandbox'])
        for lang in ('sv','en'):exercise(browser,lang)
        browser.close()
