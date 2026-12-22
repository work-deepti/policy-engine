// The company the console opens with: the business units, verticals, sites and
// levels as the owner gave them (in the repo by the owner's decision, 22 Dec
// 2026). No people are named. Headcounts and the sample policy are made up.
import type { Company } from "./world.ts";

export const COMPANY: Company = {
  // Facts from the broadest to the most specific.
  order: ["businessUnit","vertical","division","department","locationId"],
  facts: {
    "businessUnit": {
      "label": "Business unit",
      "values": {
        "BU-01": "BU-01 Manufacturing Haryana",
        "BU-02": "BU-02 Manufacturing Gujarat",
        "BU-03": "BU-03 Sales, R&D and Corporate"
      }
    },
    "vertical": {
      "label": "Vertical",
      "values": {
        "MFG": "Manufacturing",
        "DE": "Digital Enterprise",
        "RND": "R&D",
        "SALES": "Sales",
        "CORP": "Corporate"
      }
    },
    "division": {
      "label": "Division",
      "values": {
        "CXP": "CXP",
        "OTHER": "Other divisions"
      }
    },
    "department": {
      "label": "Department",
      "values": {
        "CXP4": "CXP4",
        "OTHER": "Other departments"
      }
    },
    "locationId": {
      "label": "Site",
      "values": {
        "GURUGRAM": "Gurugram plant",
        "MANESAR": "Manesar plant",
        "KHARKHODA": "Kharkhoda plant",
        "HANSALPUR": "Hansalpur plant",
        "HO": "Head office"
      }
    },
    "level": {
      "label": "Level",
      "values": {
        "GM": "General Manager",
        "DGM": "Deputy General Manager",
        "SM": "Senior Manager",
        "MGR": "Manager",
        "DM": "Deputy Manager",
        "AM": "Assistant Manager",
        "EX": "Executive"
      }
    }
  },
  places: [
    {"id":"GGN","name":"Gurugram plant","facts":{"businessUnit":"BU-01","vertical":"MFG","division":"OTHER","department":"OTHER","locationId":"GURUGRAM","locationKind":"plant"}},
    {"id":"MNS","name":"Manesar plant","facts":{"businessUnit":"BU-01","vertical":"MFG","division":"OTHER","department":"OTHER","locationId":"MANESAR","locationKind":"plant"}},
    {"id":"KKD","name":"Kharkhoda plant","facts":{"businessUnit":"BU-01","vertical":"MFG","division":"OTHER","department":"OTHER","locationId":"KHARKHODA","locationKind":"plant"}},
    {"id":"HSP","name":"Hansalpur plant","facts":{"businessUnit":"BU-02","vertical":"MFG","division":"OTHER","department":"OTHER","locationId":"HANSALPUR","locationKind":"plant"}},
    {"id":"CXP4","name":"CXP4, Digital Enterprise","facts":{"businessUnit":"BU-03","vertical":"DE","division":"CXP","department":"CXP4","locationId":"HO","locationKind":"office"}},
    {"id":"DE","name":"Digital Enterprise, other teams","facts":{"businessUnit":"BU-03","vertical":"DE","division":"OTHER","department":"OTHER","locationId":"HO","locationKind":"office"}},
    {"id":"RND","name":"R&D","facts":{"businessUnit":"BU-03","vertical":"RND","division":"OTHER","department":"OTHER","locationId":"HO","locationKind":"office"}},
    {"id":"SAL","name":"Sales","facts":{"businessUnit":"BU-03","vertical":"SALES","division":"OTHER","department":"OTHER","locationId":"HO","locationKind":"office"}},
    {"id":"COR","name":"Corporate","facts":{"businessUnit":"BU-03","vertical":"CORP","division":"OTHER","department":"OTHER","locationId":"HO","locationKind":"office"}},
  ],
  // People at each place and level, for the impact count. Made up.
  headcount: {"GGN":{"GM":24,"DGM":72,"SM":168,"MGR":336,"DM":528,"AM":624,"EX":648},"MNS":{"GM":29,"DGM":87,"SM":203,"MGR":406,"DM":638,"AM":754,"EX":783},"KKD":{"GM":9,"DGM":27,"SM":63,"MGR":126,"DM":198,"AM":234,"EX":243},"HSP":{"GM":18,"DGM":54,"SM":126,"MGR":252,"DM":396,"AM":468,"EX":486},"CXP4":{"GM":1,"DGM":2,"SM":4,"MGR":8,"DM":13,"AM":16,"EX":16},"DE":{"GM":4,"DGM":13,"SM":29,"MGR":59,"DM":92,"AM":109,"EX":113},"RND":{"GM":22,"DGM":66,"SM":154,"MGR":308,"DM":484,"AM":572,"EX":594},"SAL":{"GM":15,"DGM":45,"SM":105,"MGR":210,"DM":330,"AM":390,"EX":405},"COR":{"GM":8,"DGM":24,"SM":56,"MGR":112,"DM":176,"AM":208,"EX":216}},
  // A sample policy as an uploaded document, and what was read from it.
  sample: { name: "Domestic travel and transfer policy (sample).docx", text: "DOMESTIC TRAVEL AND TRANSFER POLICY\nSample document. Every value is made up.\nEffective date: 1 April 2027\n\n1. Who it covers\n1.1 This policy applies to all employees who travel within India on company work or who are transferred to another location by the company.\n\n2. Hotel stay\n2.1 The most the company pays for a hotel, per night and excluding taxes, is given below.\nLevel | Metro cities | Other cities\nGeneral Manager and above | ₹8,000 | ₹6,500\nSenior Manager and Manager | ₹6,500 | ₹5,000\nDeputy Manager and Assistant Manager | ₹5,000 | ₹4,000\nExecutive | ₹4,000 | ₹3,000\n2.2 CXP teams travelling to other cities may spend up to ₹4,500 per night, whatever their level.\n2.3 Metro cities are Delhi NCR, Mumbai, Bengaluru, Chennai, Kolkata and Hyderabad.\n\n3. Daily allowance\n3.1 Employees receive a daily allowance of Rs. 1,000 for each day of travel. Senior Managers and above receive Rs. 1,500 a day.\n3.2 Under no circumstances will the daily allowance exceed Rs. 2,000 a day.\n\n4. Mode of travel\n4.1 Deputy General Managers and above may travel by business class on flights longer than three hours. All other employees travel by economy class.\n\n5. Approval\n5.1 Domestic travel must be approved by the line manager and then by the functional head. For Managers and above, approval by the functional head is sufficient.\n5.2 Travel claims must be submitted within 15 days of return.\n\n6. Transfer\n6.1 A transferred employee is entitled to 6 days of paid joining leave and to a relocation allowance of Rs. 40,000. Managers and above are entitled to a relocation allowance of Rs. 75,000.\n6.2 Junior Engineers receive a relocation allowance of Rs. 30,000.\n\n7. Privilege leave\n7.1 With effect from the date of this policy, privilege leave will be 15 days in a year for all employees.\n\n8. Exceptions\n8.1 Any deviation from this policy requires the approval of the Head of HR, who may allow it in deserving cases.", reading: {"title":"Domestic travel and transfer policy","effectiveFrom":"2027-04-01","topics":[{"id":"travel.hotel","title":"Hotel on domestic travel","asks":[{"name":"cityClass","label":"Class of city","choices":{"metro":"Metro cities","other":"Other cities"}}],"fields":[{"name":"perNight","label":"Hotel, excluding taxes","type":"money","unit":"a night","choices":null}]},{"id":"travel.dailyAllowance","title":"Daily allowance on travel","asks":[],"fields":[{"name":"perDay","label":"Daily allowance","type":"money","unit":"a day","choices":null}]},{"id":"travel.flightClass","title":"Class of travel on flights","asks":[{"name":"flightLength","label":"Length of flight","choices":{"over3":"Longer than three hours","upto3":"Three hours or less"}}],"fields":[{"name":"travelClass","label":"Class of travel","type":"choice","unit":null,"choices":{"business":"Business class","economy":"Economy class"}}]},{"id":"travel.approval","title":"Approval for domestic travel","asks":[],"fields":[{"name":"approvers","label":"Approval order","type":"steps","unit":null,"choices":null}]},{"id":"travel.claimDeadline","title":"Time to submit travel claims","asks":[],"fields":[{"name":"days","label":"Days after return","type":"number","unit":"days","choices":null}]},{"id":"transfer.joiningLeave","title":"Joining leave on transfer","asks":[],"fields":[{"name":"days","label":"Paid joining leave","type":"number","unit":"days","choices":null}]},{"id":"transfer.relocationAllowance","title":"Relocation allowance on transfer","asks":[],"fields":[{"name":"amount","label":"Relocation allowance","type":"money","unit":null,"choices":null}]}],"rules":[{"topic":"travel.hotel","who":[{"fact":"level","in":["GM"]}],"about":{"cityClass":["metro"]},"kind":"is","values":{"perNight":8000},"reason":"General Managers and above can spend up to ₹8,000 a night on a hotel in metro cities, excluding taxes.","quote":"General Manager and above | ₹8,000 | ₹6,500","clause":"2.1","winsOver":false,"unsure":null},{"topic":"travel.hotel","who":[{"fact":"level","in":["GM"]}],"about":{"cityClass":["other"]},"kind":"is","values":{"perNight":6500},"reason":"General Managers and above can spend up to ₹6,500 a night on a hotel in other cities, excluding taxes.","quote":"General Manager and above | ₹8,000 | ₹6,500","clause":"2.1","winsOver":false,"unsure":null},{"topic":"travel.hotel","who":[{"fact":"level","in":["SM","MGR"]}],"about":{"cityClass":["metro"]},"kind":"is","values":{"perNight":6500},"reason":"Senior Managers and Managers can spend up to ₹6,500 a night on a hotel in metro cities, excluding taxes.","quote":"Senior Manager and Manager | ₹6,500 | ₹5,000","clause":"2.1","winsOver":false,"unsure":"Deputy General Manager is not listed in the hotel table"},{"topic":"travel.hotel","who":[{"fact":"level","in":["SM","MGR"]}],"about":{"cityClass":["other"]},"kind":"is","values":{"perNight":5000},"reason":"Senior Managers and Managers can spend up to ₹5,000 a night on a hotel in other cities, excluding taxes.","quote":"Senior Manager and Manager | ₹6,500 | ₹5,000","clause":"2.1","winsOver":false,"unsure":"Deputy General Manager is not listed in the hotel table"},{"topic":"travel.hotel","who":[{"fact":"level","in":["DM","AM"]}],"about":{"cityClass":["metro"]},"kind":"is","values":{"perNight":5000},"reason":"Deputy and Assistant Managers can spend up to ₹5,000 a night on a hotel in metro cities, excluding taxes.","quote":"Deputy Manager and Assistant Manager | ₹5,000 | ₹4,000","clause":"2.1","winsOver":false,"unsure":null},{"topic":"travel.hotel","who":[{"fact":"level","in":["DM","AM"]}],"about":{"cityClass":["other"]},"kind":"is","values":{"perNight":4000},"reason":"Deputy and Assistant Managers can spend up to ₹4,000 a night on a hotel in other cities, excluding taxes.","quote":"Deputy Manager and Assistant Manager | ₹5,000 | ₹4,000","clause":"2.1","winsOver":false,"unsure":null},{"topic":"travel.hotel","who":[{"fact":"level","in":["EX"]}],"about":{"cityClass":["metro"]},"kind":"is","values":{"perNight":4000},"reason":"Executives can spend up to ₹4,000 a night on a hotel in metro cities, excluding taxes.","quote":"Executive | ₹4,000 | ₹3,000","clause":"2.1","winsOver":false,"unsure":null},{"topic":"travel.hotel","who":[{"fact":"level","in":["EX"]}],"about":{"cityClass":["other"]},"kind":"is","values":{"perNight":3000},"reason":"Executives can spend up to ₹3,000 a night on a hotel in other cities, excluding taxes.","quote":"Executive | ₹4,000 | ₹3,000","clause":"2.1","winsOver":false,"unsure":null},{"topic":"travel.hotel","who":[{"fact":"division","in":["CXP"]}],"about":{"cityClass":["other"]},"kind":"is","values":{"perNight":4500},"reason":"CXP teams can spend up to ₹4,500 a night on a hotel in other cities, whatever their level.","quote":"CXP teams travelling to other cities may spend up to ₹4,500 per night, whatever their level.","clause":"2.2","winsOver":true,"unsure":"This lowers the limit for CXP Managers and above, whose table limit is higher"},{"topic":"travel.dailyAllowance","who":[],"about":{},"kind":"is","values":{"perDay":1000},"reason":"Employees get a daily allowance of ₹1,000 for each day of travel.","quote":"Employees receive a daily allowance of Rs. 1,000 for each day of travel.","clause":"3.1","winsOver":false,"unsure":null},{"topic":"travel.dailyAllowance","who":[{"fact":"level","in":["GM","DGM","SM"]}],"about":{},"kind":"is","values":{"perDay":1500},"reason":"Senior Managers and above get a daily allowance of ₹1,500 a day.","quote":"Senior Managers and above receive Rs. 1,500 a day.","clause":"3.1","winsOver":false,"unsure":null},{"topic":"travel.dailyAllowance","who":[],"about":{},"kind":"atMost","values":{"perDay":2000},"reason":"The daily allowance can never be more than ₹2,000 a day.","quote":"Under no circumstances will the daily allowance exceed Rs. 2,000 a day.","clause":"3.2","winsOver":false,"unsure":null},{"topic":"travel.flightClass","who":[{"fact":"level","in":["GM","DGM"]}],"about":{"flightLength":["over3"]},"kind":"is","values":{"travelClass":"business"},"reason":"Deputy General Managers and above may travel by business class on flights longer than three hours.","quote":"Deputy General Managers and above may travel by business class on flights longer than three hours.","clause":"4.1","winsOver":false,"unsure":null},{"topic":"travel.flightClass","who":[],"about":{},"kind":"is","values":{"travelClass":"economy"},"reason":"Everyone else travels by economy class.","quote":"All other employees travel by economy class.","clause":"4.1","winsOver":false,"unsure":"Covers Deputy General Managers and above on flights of three hours or less"},{"topic":"travel.approval","who":[],"about":{},"kind":"is","values":{"approvers":["Line manager","Functional head"]},"reason":"Domestic travel is approved by your line manager and then your functional head.","quote":"Domestic travel must be approved by the line manager and then by the functional head.","clause":"5.1","winsOver":false,"unsure":null},{"topic":"travel.approval","who":[{"fact":"level","in":["GM","DGM","SM","MGR"]}],"about":{},"kind":"is","values":{"approvers":["Functional head"]},"reason":"For Managers and above, approval by the functional head is enough.","quote":"For Managers and above, approval by the functional head is sufficient.","clause":"5.1","winsOver":false,"unsure":null},{"topic":"travel.claimDeadline","who":[],"about":{},"kind":"is","values":{"days":15},"reason":"Submit travel claims within 15 days of your return.","quote":"Travel claims must be submitted within 15 days of return.","clause":"5.2","winsOver":false,"unsure":null},{"topic":"transfer.joiningLeave","who":[],"about":{},"kind":"is","values":{"days":6},"reason":"A transferred employee gets 6 days of paid joining leave.","quote":"A transferred employee is entitled to 6 days of paid joining leave","clause":"6.1","winsOver":false,"unsure":null},{"topic":"transfer.relocationAllowance","who":[],"about":{},"kind":"is","values":{"amount":40000},"reason":"A transferred employee gets a relocation allowance of ₹40,000.","quote":"A transferred employee is entitled to 6 days of paid joining leave and to a relocation allowance of Rs. 40,000.","clause":"6.1","winsOver":false,"unsure":null},{"topic":"transfer.relocationAllowance","who":[{"fact":"level","in":["GM","DGM","SM","MGR"]}],"about":{},"kind":"is","values":{"amount":75000},"reason":"Managers and above get a relocation allowance of ₹75,000 on transfer.","quote":"Managers and above are entitled to a relocation allowance of Rs. 75,000.","clause":"6.1","winsOver":false,"unsure":null},{"topic":"transfer.relocationAllowance","who":[{"fact":"level","in":["Junior Engineer"]}],"about":{},"kind":"is","values":{"amount":30000},"reason":"Junior Engineers get a relocation allowance of ₹30,000 on transfer.","quote":"Junior Engineers receive a relocation allowance of Rs. 30,000.","clause":"6.2","winsOver":false,"unsure":"Junior Engineer is not in the list of levels"},{"topic":"leave.entitlement","who":[],"about":{"leaveType":["PL"]},"kind":"is","values":{"annualDays":15},"reason":"All employees get 15 days of privilege leave a year from 1 Apr 2027.","quote":"With effect from the date of this policy, privilege leave will be 15 days in a year for all employees.","clause":"7.1","winsOver":false,"unsure":"Changes privilege leave within a travel and transfer policy"}],"left":[{"quote":"This policy applies to all employees who travel within India on company work or who are transferred to another location by the company.","why":"Scope of the policy"},{"quote":"Metro cities are Delhi NCR, Mumbai, Bengaluru, Chennai, Kolkata and Hyderabad.","why":"Definition of metro cities"},{"quote":"Any deviation from this policy requires the approval of the Head of HR, who may allow it in deserving cases.","why":"Discretion for exceptions"}]} },
};
