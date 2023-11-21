QT += core gui widgets sql

CONFIG += c++17

SOURCES += \
    data.cpp \
    dataquery.cpp \
    main.cpp \
    mainwindow.cpp \
    missionselection.cpp \
    missionsimulation.cpp \
    parameterquery.cpp \
    predictiveevaluation.cpp \
    riskanalysis.cpp \
    satellitesimulation.cpp \
    stationinformation.cpp \
    tool.cpp \
    voltageprediction.cpp

HEADERS += \
    data.h \
    dataquery.h \
    mainwindow.h \
    missionselection.h \
    missionsimulation.h \
    parameterquery.h \
    predictiveevaluation.h \
    riskanalysis.h \
    satellitesimulation.h \
    stationinformation.h \
    tool.h \
    voltageprediction.h

FORMS += \
    dataquery.ui \
    mainwindow.ui \
    missionselection.ui \
    missionsimulation.ui \
    parameterquery.ui \
    predictiveevaluation.ui \
    riskanalysis.ui \
    satellitesimulation.ui \
    stationinformation.ui \
    voltageprediction.ui

DESTDIR = $$PWD/bin

INCLUDEPATH += "C:\Users\txwx\AppData\Local\Programs\Python\Python312\include"

LIBS += "C:\Users\txwx\AppData\Local\Programs\Python\Python312\libs\python312_d.lib"
